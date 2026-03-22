import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  tryRecordWebhookEvent,
  upsertCustomer,
  markEventProcessed,
  markEventFailed,
} from "@/lib/webhook/event-logger";
import {
  handleOneTimePurchase,
  handleSubscriptionGrant,
  markSubscriptionProcessed,
  markSubscriptionFailed,
  markCheckOutComplete,
} from "@/lib/entitlements/service";
import { object } from "zod/v3";
/**
 * Creem Webhook 处理器
 * POST https://loc-strategy-preference-librarian.trycloudflare.com/api/webhooks/creem
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,

  // ─────────────────────────────────────────────────────────────
  // onGrantAccess
  // SDK 在以下事件时调用：
  //   subscription.active | subscription.trialing | subscription.paid
  // ─────────────────────────────────────────────────────────────
  onGrantAccess: async ({ product, customer, metadata, reason, ...rest }) => {
    console.log("[Creem Webhook] onGrantAccess received:", {
      customer,
      metadata,
      reason,
      product,
      rest,
    });
    const db = createAdminClient();

    const userId: string | null =
      String(metadata?.userId || metadata?.referenceId || "") || null;

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    try {
      // 同步客户记录（新建 or 补填 user_id）
      await upsertCustomer(db, {
        creemCustomerId: customer?.id ?? "",
        email: customer?.email ?? "",
        name: customer?.name ?? "",
        country: customer?.country ?? "",
        userId: userId, // 优先使用 metadata 中的 referrerId 作为 userId
      });

      await handleSubscriptionGrant(db, {
        creemSubscriptionId: rest.id,
        creemCustomerId: customer.id,
        userId: userId,
        productId: product.id,
        productName: product.name,
        status: rest.status,
        billingPeriod: product.billing_period,
        currentPeriodStart: rest.current_period_start_date,
        currentPeriodEnd: rest.current_period_end_date,
        trialEnd: undefined,
        metadata: metadata,
        reason: reason, // 触发原因，用于日志
        uni: rest.id + "-" + reason + "-" + rest.created_at.toString(), // 生成一个唯一标识，防止重复发放
      });

      await markSubscriptionProcessed(
        db,
        rest.id + "-" + reason + "-" + rest.created_at.toString(),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[Creem Webhook] Error upserting customer:", msg);
      await markSubscriptionFailed(
        db,
        rest.id + "-" + reason + "-" + rest.created_at.toString(),
        msg,
      );
      return;
    }
  },

  // 一次性购买完成 & 订阅首次付款完成
  onCheckoutCompleted: async ({
    webhookEventType,
    webhookId,
    webhookCreatedAt,
    // 下面这些来自 NormalizedCheckoutEntity（按你项目的实际类型提示为准）
    customer,
    product,
    subscription,
    id,
    metadata,
    ...rest
  }) => {
    console.log("[Creem Webhook] onCheckoutCompleted received:", {
      customer,
      webhookId,
      product,
      subscription,
      ...rest,
    });

    const db = createAdminClient();

    // 幂等性检查
    const status = await tryRecordWebhookEvent(
      db,
      webhookId,
      webhookEventType,
      webhookCreatedAt,
      rest,
    );
    if (status === "already_processed") {
      console.log(
        `[Creem Webhook] Event ${webhookId} already processed, skipping.`,
        webhookId,
      );
      return;
    }

    try {
      let userId: string | null =
        String(metadata?.userId || metadata?.referenceId || "") || null;

      if (!userId && customer?.email) {
        const { data: profile } = await db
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

      // 3. 同步客户记录（新建 or 补填 user_id）
      await upsertCustomer(db, {
        creemCustomerId: subscription?.customer ?? "",
        email: customer?.email ?? "",
        name: customer?.name ?? "",
        country: customer?.country ?? "",
        userId: userId, // 优先使用 metadata 中的 referrerId 作为 userId
      });

      if (!subscription) {
        await handleOneTimePurchase(db, {
          eventId: webhookId,
          creemOrderId: id || "",
          creemCustomerId: customer?.id ?? "",
          userId: userId,
          productId: product.id,
          productName: product.name,
          amount: product.price,
          currency: product.currency,
          checkoutId: id || undefined,
          metadata: metadata,
        });
      }

      await markEventProcessed(db, webhookId);
      await markCheckOutComplete(db, id);
      console.log(
        "[Creem Webhook] ✅ Successfully processed checkout completed for",
        userId,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await markEventFailed(db, webhookId, msg);
      console.error(
        "[Creem Webhook] ❌ Error processing checkout completed:",
        msg,
      );
    }
  },

  // 订阅取消/退款 Subscription expired
  onRevokeAccess: async ({ customer, metadata }) => {
    console.log(
      `[Creem Webhook] Access revoked for ${metadata?.userId || customer?.email}`,
    );
    // TODO: 降级用户 plan
  },
});
