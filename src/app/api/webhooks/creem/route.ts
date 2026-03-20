import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  getEntitlementByProductId,
} from "@/config/creem-entitlements";

/**
 * Creem Webhook 处理器
 * POST https://loc-strategy-preference-librarian.trycloudflare.com/api/webhooks/creem
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,

  // 订阅类事件（subscription.active / trialing / paid）
  onGrantAccess: async ({
    customer,
    metadata,
    webhookId,
    reason,
    eventType,
    ...rest
  }) => {
    console.log("[Creem Webhook] onGrantAccess received:", {
      customer,
      metadata,
      webhookId,
      reason,
      eventType,
      ...rest,
    });

    const supabase = createAdminClient();

    // 1. 幂等性检查
    const { data: existingEvent } = await supabase
      .from("creem_webhook_events")
      .select("id")
      .eq("creem_event_id", webhookId)
      .single();

    if (existingEvent) {
      console.log(
        "[Creem Webhook] Event already processed, skipping:",
        webhookId,
      );
      return;
    }

    // 2. 记录原始 payload
    await supabase.from("creem_webhook_events").insert({
      creem_event_id: webhookId,
      event_type: eventType || reason || "grant_access",
      payload: { customer, metadata, webhookId, reason, ...rest },
      processed: false,
      webhook_created_at: new Date(rest.webhookCreatedAt).toISOString(),
    });

    // 3. 确定 userId
    let userId: string | null =
      (metadata as any)?.userId ||
      (metadata as any)?.referenceId ||
      null;

    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", customer.email)
        .single();
      if (profile) userId = profile.id;
    }

    if (!userId) {
      await supabase
        .from("creem_webhook_events")
        .update({ error: "Could not determine userId" })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 4. 从配置中查找权益
    const productId = (rest as any)?.productId;
    const entitlement = productId
      ? getEntitlementByProductId(productId)
      : undefined;

    if (!entitlement) {
      console.error(
        "[Creem Webhook] No entitlement config found for product:",
        productId,
      );
      await supabase
        .from("creem_webhook_events")
        .update({ error: `No entitlement for product: ${productId}` })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 5. 处理支付
    const { error } = await supabase.rpc("process_payment", {
      user_uuid: userId,
      item_type: "pro",
      amount_credits: entitlement.credits,
      expires_in_days: entitlement.expiresInDays,
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
      await supabase
        .from("creem_webhook_events")
        .update({ error: error.message })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 6. 标记已处理
    await supabase
      .from("creem_webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq("creem_event_id", webhookId);

    console.log(
      `[Creem Webhook] Successfully granted ${entitlement.credits} credits (${entitlement.entitlementKey}) to`,
      userId,
    );
  },

  // 一次性购买完成
  onCheckoutCompleted: async ({
    webhookId,
    eventType,
    customer,
    product,
    ...rest
  }) => {
    console.log("[Creem Webhook] onCheckoutCompleted received:", {
      customer,
      product,
      webhookId,
      eventType,
      ...rest,
    });

    const supabase = createAdminClient();

    // 1. 幂等性检查
    const { data: existingEvent } = await supabase
      .from("creem_webhook_events")
      .select("id")
      .eq("creem_event_id", webhookId)
      .single();

    if (existingEvent) {
      console.log(
        "[Creem Webhook] Event already processed, skipping:",
        webhookId,
      );
      return;
    }

    // 2. 记录原始 payload
    await supabase.from("creem_webhook_events").insert({
      creem_event_id: webhookId,
      event_type: eventType || "checkout.completed",
      payload: { customer, product, webhookId, ...rest },
      processed: false,
      webhook_created_at: new Date(rest.webhookCreatedAt).toISOString(),
    });

    // 3. 确定 userId
    let userId: string | null =
      (product?.metadata as any)?.userId ||
      (product?.metadata as any)?.referenceId ||
      (rest as any)?.metadata?.userId ||
      (rest as any)?.metadata?.referenceId ||
      null;

    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", customer.email)
        .single();
      if (profile) userId = profile.id;
    }

    if (!userId) {
      await supabase
        .from("creem_webhook_events")
        .update({ error: "Could not determine userId" })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 4. 从配置中查找权益
    const productId = product?.id;
    const entitlement = productId
      ? getEntitlementByProductId(productId)
      : undefined;

    if (!entitlement) {
      console.error(
        "[Creem Webhook] No entitlement config found for product:",
        productId,
      );
      await supabase
        .from("creem_webhook_events")
        .update({ error: `No entitlement for product: ${productId}` })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 5. 处理支付
    const { error } = await supabase.rpc("process_payment", {
      user_uuid: userId,
      item_type: "one_time",
      amount_credits: entitlement.credits,
      expires_in_days: entitlement.expiresInDays,
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
      await supabase
        .from("creem_webhook_events")
        .update({ error: error.message })
        .eq("creem_event_id", webhookId);
      return;
    }

    // 6. 标记已处理
    await supabase
      .from("creem_webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq("creem_event_id", webhookId);

    console.log(
      `[Creem Webhook] Successfully granted ${entitlement.credits} credits (${entitlement.entitlementKey}) to`,
      userId,
    );
  },

  // 订阅取消/退款
  onRevokeAccess: async ({ customer, referenceId }) => {
    console.log(
      `[Creem Webhook] Access revoked for ${referenceId || customer?.email}`,
    );
  },
});
