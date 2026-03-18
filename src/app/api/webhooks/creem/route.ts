import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Creem Webhook 处理器
 * POST https://loc-strategy-preference-librarian.trycloudflare.com/api/webhooks/creem
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,

  // 💡 钩子 1：用户完成支付，应当授予权限（适用于一次性购买或订阅开始）
  onGrantAccess: async ({ customer, metadata, referenceId, webhookId }) => {
    console.log("[Creem Webhook] onGrantAccess - webhookId:", webhookId);
    const supabase = createAdminClient();

    // 1. 幂等性检查
    const { data: existingEvent } = await supabase
      .from("webhook_events")
      .select("id")
      .eq("event_id", webhookId)
      .single();

    if (existingEvent) {
      console.log(
        "[Creem Webhook] Event already processed, skipping:",
        webhookId,
      );
      return;
    }

    // 2. 确定 userId
    let userId: string | null = null;
    if (referenceId) userId = referenceId;
    if (!userId && metadata)
      userId =
        (metadata as any)?.userId || (metadata as any)?.referenceId || null;
    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", customer.email)
        .single();
      if (profile) userId = profile.id;
    }

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    // 3. 处理支付
    const { error } = await supabase.rpc("process_payment", {
      user_uuid: userId,
      item_type: "one_time",
      amount_credits: 50,
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
      return; // 不记录事件，允许补偿机制处理
    }

    // 4. 记录事件（仅在成功时）
    await supabase.from("webhook_events").insert({
      event_id: webhookId,
      event_type: "grant_access",
      checkout_id: referenceId,
      user_id: userId,
    });
    console.log("[Creem Webhook] Successfully granted credits to", userId);
  },

  // checkout 完成（一次性支付）（可选）：纯粹的结账完成事件
  onCheckoutCompleted: async ({
    customer,
    metadata,
    referenceId,
    webhookId,
  }) => {
    console.log("[Creem Webhook] onCheckoutCompleted - webhookId:", webhookId);
    const supabase = createAdminClient();

    // 1. 幂等性检查
    const { data: existingEvent } = await supabase
      .from("webhook_events")
      .select("id")
      .eq("event_id", webhookId)
      .single();

    if (existingEvent) {
      console.log(
        "[Creem Webhook] Event already processed, skipping:",
        webhookId,
      );
      return;
    }

    // 2. 确定 userId
    let userId: string | null =
      referenceId ||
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
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    // 3. 处理支付
    const { error } = await supabase.rpc("process_payment", {
      user_uuid: userId,
      item_type: "one_time",
      amount_credits: 50,
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
      return; // 不记录事件，允许补偿机制处理
    }

    // 4. 记录事件（仅在成功时）
    await supabase.from("webhook_events").insert({
      event_id: webhookId,
      event_type: "checkout_completed",
      checkout_id: referenceId,
      user_id: userId,
    });
    console.log("[Creem Webhook] Successfully granted credits to", userId);
  },

  // 订阅激活
  onSubscriptionActive: async ({
    customer,
    metadata,
    referenceId,
    webhookId,
  }) => {
    console.log("[Creem Webhook] onSubscriptionActive - webhookId:", webhookId);
    const supabase = createAdminClient();

    // 1. 幂等性检查
    const { data: existingEvent } = await supabase
      .from("webhook_events")
      .select("id")
      .eq("event_id", webhookId)
      .single();

    if (existingEvent) {
      console.log(
        "[Creem Webhook] Event already processed, skipping:",
        webhookId,
      );
      return;
    }

    // 2. 确定 userId
    let userId: string | null =
      referenceId ||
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
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    // 3. 处理支付
    const { error } = await supabase.rpc("process_payment", {
      user_uuid: userId,
      item_type: "pro",
      amount_credits: 300,
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
      return; // 不记录事件，允许补偿机制处理
    }

    // 4. 记录事件（仅在成功时）
    await supabase.from("webhook_events").insert({
      event_id: webhookId,
      event_type: "subscription_active",
      checkout_id: referenceId,
      user_id: userId,
    });
    console.log("[Creem Webhook] Successfully granted Pro credits to", userId);
  },

  // 💡 钩子 2：用户权限被收回（适用于订阅取消、退款、支付失败等）
  onRevokeAccess: async ({ customer, referenceId }) => {
    console.log(
      `[Creem Webhook] Access revoked for ${referenceId || customer?.email}`,
    );

    // TODO: 在这里执行你的数据库降级操作
    // db.users.update({ where: { id: userId }, data: { plan: 'FREE' } })
  },
});
