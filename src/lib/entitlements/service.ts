// lib/entitlements/service.ts
// 权益发放/撤销核心服务 —— 所有操作都经过幂等检查

import type { SupabaseClient } from "@supabase/supabase-js";
import { getEntitlementByProductId, Entitlement } from "./creem-entitlements";

type DB = SupabaseClient;

// ----------------------------------------------------------------
// 一次性购买：处理 checkout.completed
// ----------------------------------------------------------------
export async function handleOneTimePurchase(
  db: DB,
  params: {
    eventId: string;
    creemOrderId: string;
    creemCustomerId: string;
    userId: string;
    productId: string;
    productName: string;
    amount: number;
    currency: string;
    checkoutId?: string;
    metadata?: Record<string, unknown>;
  },
) {
  const config = getEntitlementByProductId(params.productId);
  if (!config) {
    console.warn(
      `[handleOneTimePurchase] No entitlement config for product ${params.productId}`,
    );
    return { skipped: false, reason: "no_entitlement_config" };
  }

  // 1. 幂等检查：订单是否已处理
  const { data: existingOrder } = await db
    .from("creem_orders")
    .select("id, status")
    .eq("creem_order_id", params.creemOrderId)
    .maybeSingle();

  if (existingOrder?.status === "completed") {
    console.log(
      `[handleOneTimePurchase] Order ${params.creemOrderId} already processed, skipping.`,
    );
    return { skipped: true, reason: "already_processed" };
  }

  // 2. 插入/更新订单记录
  const { error: orderError } = await db.from("creem_orders").upsert(
    {
      creem_order_id: params.creemOrderId,
      creem_customer_id: params.creemCustomerId,
      user_id: params.userId,
      product_id: params.productId,
      product_name: params.productName,
      amount: params.amount,
      currency: params.currency,
      status: "pending",
      checkout_id: params.checkoutId ?? null,
      metadata: params.metadata ?? {},
    },
    { onConflict: "creem_order_id" },
  );

  if (orderError) throw new Error(`Order upsert failed: ${orderError.message}`);

  // 3. 发放权益（需要 user_id）
  await grantEntitlement(db, {
    userId: params.userId,
    config: config,
  });

  return { skipped: false, entitlementGranted: true };
}

// ----------------------------------------------------------------
// 订阅激活/续期：发放权益
// ----------------------------------------------------------------
export async function handleSubscriptionGrant(
  db: DB,
  params: {
    creemSubscriptionId: string;
    creemCustomerId: string;
    userId: string;
    productId: string;
    productName: string;
    status: string;
    billingPeriod?: string;
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
    trialEnd?: string;
    metadata?: Record<string, unknown>;
    reason: string; // 触发原因，用于日志
    uni: string; // 幂等约束字段
  },
) {
  // 0. 幂等检查：订单是否已处理
  const { data: existingSubscription } = await db
    .from("creem_subscriptions")
    .select("id, status")
    .eq("uni", params.uni)
    .maybeSingle();

  if (existingSubscription?.status === "active") {
    console.log(
      `[handleSubscriptionGrant] Subscription ${params.creemSubscriptionId} already processed, skipping.`,
    );
    return { skipped: true, reason: "already_processed" };
  }

  // 1. 插入/更新订阅记录
  const { error: subError } = await db.from("creem_subscriptions").upsert(
    {
      creem_subscription_id: params.creemSubscriptionId,
      creem_customer_id: params.creemCustomerId,
      user_id: params.userId,
      product_id: params.productId,
      product_name: params.productName,
      status: params.status,
      billing_period: params.billingPeriod ?? null,
      current_period_start: params.currentPeriodStart ?? null,
      current_period_end: params.currentPeriodEnd ?? null,
      cancel_at_period_end: false,
      metadata: params.metadata ?? {},
      reason: params.reason,
      uni: params.uni,
    },
    { onConflict: "uni" },
  );

  if (subError) {
    throw new Error(`Subscription upsert failed: ${subError.message}`);
  }

  const config = getEntitlementByProductId(params.productId);

  if (!config) {
    console.warn(
      `[handleSubscriptionGrant] No entitlement config for product ${params.productId}`,
    );
    return { skipped: false, entitlementGranted: false };
  }

  if (params.reason != "subscription_paid") {
    console.warn(`[handleSubscriptionGrant] subscription  not paid`);
    return { skipped: false, entitlementGranted: false };
  }

  // 2. 发放权益（包含当前周期结束时间作为过期时间）
  await grantEntitlement(db, {
    userId: params.userId,
    config: config,
    period_end_date: params.currentPeriodEnd, // 订阅权益过期时间与当前周期结束时间一致
  });

  return { skipped: false, entitlementGranted: true };
}

// ----------------------------------------------------------------
// 订阅撤销：取消/过期/暂停
// ----------------------------------------------------------------
export async function handleSubscriptionRevoke(
  db: DB,
  params: {
    creemSubscriptionId: string;
    userId: string | null;
    productId: string;
    newStatus: string;
    canceledAt?: string;
    cancelAtPeriodEnd?: boolean;
  },
) {
  // 1. 更新订阅状态
  const { error: subError } = await db
    .from("creem_subscriptions")
    .update({
      status: params.newStatus,
      canceled_at: params.canceledAt ?? null,
      cancel_at_period_end: params.cancelAtPeriodEnd ?? false,
    })
    .eq("creem_subscription_id", params.creemSubscriptionId);

  if (subError)
    throw new Error(`Subscription update failed: ${subError.message}`);

  if (!params.userId) return;

  console.log(
    `[handleSubscriptionRevoke] Revoked entitlements for user ${params.userId}, sub ${params.creemSubscriptionId}, status: ${params.newStatus}`,
  );
}

// ----------------------------------------------------------------a
// 内部：发放权益（带幂等约束）
// ----------------------------------------------------------------
async function grantEntitlement(
  db: DB,
  params: {
    userId: string;
    config: Entitlement;
    period_end_date?: Date; // 可选：订阅权益的过期时间
  },
) {
  const { error } = await db.rpc("process_payment", {
    user_uuid: params.userId,
    item_type: params.config.type,
    amount_credits: params.config.credits,
    period_end_date: params.period_end_date,
  });

  if (error) {
    console.error("[Creem Webhook] DB Error process_payment:", error);
    throw new Error(`Subscription process_payment failed: ${error.message}`);
  }

  console.log(
    `[grantEntitlement]  ✅  Granted "${params.config.entitlementKey}" to user ${params.userId} (source: ${params.config.type}/${params.config.credits})`,
  );
}

/**
 * 将事件标记为处理成功
 */
export async function markSubscriptionProcessed(db: DB, uni: string) {
  const { error } = await db
    .from("creem_subscriptions")
    .update({
      processed: true,
      processed_at: new Date().toISOString(),
    })
    .eq("uni", uni);

  if (error) {
    console.error(`[markEventProcessed] Failed for ${uni}:`, error);
  }
}

/**
 * 将事件标记为处理失败（记录错误，便于排查和手动重试）
 */
export async function markSubscriptionFailed(
  db: DB,
  uni: string,
  errorMsg?: string,
) {
  await db.rpc("increment_subscription_retry_count", { p_uni: uni });
  if (errorMsg) {
    console.warn(`[markSubscriptionFailed] Error logged for ${uni}:`, errorMsg);
  }
}

export async function markCheckOutComplete(db: DB, creemOrderId: string) {
  await db
    .from("creem_orders")
    .update({
      status: "completed",
    })
    .eq("creem_order_id", creemOrderId);
}
