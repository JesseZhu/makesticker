import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  upsertCustomer,
  tryRecordWebhookEvent,
  markEventProcessed,
  markEventFailed,
  tryRecordSubscriptionWebhookEvent,
  markSubscriptionEventProcessed,
  markSubscriptionEventFailed,
} from "@/lib/webhook/event-logger";
import {
  handleOneTimePurchase,
  handleSubscriptionGrant,
  handleSubscriptionRevoke,
} from "@/lib/entitlements/service";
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
  onGrantAccess: async ({
    last_transaction_id,
    product,
    customer,
    metadata,
    reason,
    ...rest
  }) => {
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

    if (!last_transaction_id) {
      console.error("[Creem Webhook] Could not determine last_transaction_id");
      return;
    }

    const status = await tryRecordSubscriptionWebhookEvent(
      db,
      generateIdempotencyKey(rest), // 生成幂等键
      reason,
      rest.id, // 使用 subscription ID 作为幂等约束字段
      rest,
    );

    if (status === "already_processed") {
      console.log(
        `[Creem Webhook] Event ${last_transaction_id} already processed, skipping.`,
        last_transaction_id,
      );
      return;
    }
    // 同步客户记录（新建 or 补填 user_id）
    await upsertCustomer(db, {
      creemCustomerId: customer?.id ?? "",
      email: customer?.email ?? "",
      name: customer?.name ?? "",
      country: customer?.country ?? "",
      userId: userId, // 优先使用 metadata 中的 referrerId 作为 userId
    });

    try {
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
        uni: generateIdempotencyKey(rest), // 生成一个唯一标识，防止重复发放
      });

      await markSubscriptionEventProcessed(db, generateIdempotencyKey(rest));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[Creem Webhook] Error upserting customer:", msg);
      await markSubscriptionEventFailed(db, generateIdempotencyKey(rest), msg);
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
      const userId: string | null =
        String(metadata?.userId || metadata?.referenceId || "") || null;

      if (!userId) {
        console.error("[Creem Webhook] Could not determine userId");
        return;
      }

      // 3. 同步客户记录（新建 or 补填 user_id）
      await upsertCustomer(db, {
        creemCustomerId: customer?.id ?? "",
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
  onSubscriptionCanceled: async ({ id, customer, metadata, ...rest }) => {
    console.log("[Creem Webhook] onSubscriptionCanceled received:", {
      customer,
      metadata,
      id, // subscription ID
      rest,
    });

    const userId: string | null =
      String(metadata?.userId || metadata?.referenceId || "") || null;

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }
  },

  // 订阅取消/退款 Subscription expired
  onRevokeAccess: async ({ reason, id, customer, metadata, ...rest }) => {
    console.log("[Creem Webhook] onRevokeAccess received:", {
      customer,
      metadata,
      id, // subscription ID
      rest,
    });

    const userId: string | null =
      String(metadata?.userId || metadata?.referenceId || "") || null;

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    const db = createAdminClient();

    await handleSubscriptionRevoke(db, {
      userId: userId,
      creemSubscriptionId: id,
      reason: reason ?? "unknown", // 触发原因，用于日志
      payload: rest,
    });
  },
});

interface WebhookPayload {
  id: string;
  reason?: string;
  last_transaction_id?: string;
  current_period_end_date?: string;
  updated_at?: string;
}

function buildKey(...args: (string | number | undefined)[]) {
  return args.filter(Boolean).join("_"); // 这里换成下划线拼接
}

// 3. 重构你的业务函数
function generateIdempotencyKey(payload: any): string {
  // 如果有交易 ID
  if (payload.last_transaction_id) {
    // 使用工具函数，如果 reason 不存在，它会自动忽略，生成 "txn_123" 而不是 "txn_123_undefined"
    return buildKey("txn", payload.last_transaction_id, payload.reason);
  }

  // 兜底逻辑
  const fallbackDate = payload.current_period_end_date || payload.updated_at;
  return buildKey("sub", payload.id, payload.reason, fallbackDate);
}
