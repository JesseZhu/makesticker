// lib/webhook/event-logger.ts
// Webhook 事件幂等日志服务

import type { SupabaseClient } from "@supabase/supabase-js";

type DB = SupabaseClient;

export type EventLogStatus = "new" | "already_processed" | "processing";

// ── 同步 Creem 客户，返回关联的本地 user_id ───────────────────────
// userId 优先从 metadata.referenceId 传入；冲突时若已有 user_id 则保留不覆盖
export async function upsertCustomer(
  db: DB,
  params: {
    creemCustomerId: string;
    email: string;
    name?: string;
    country?: string;
    userId?: string | null; // ← 新增：来自 metadata.referenceId
  },
): Promise<string | null> {
  const { data, error } = await db
    .from("creem_customers")
    .upsert(
      {
        creem_customer_id: params.creemCustomerId,
        email: params.email,
        name: params.name ?? null,
        country: params.country ?? null,
        user_id: params.userId ?? null, // ← 写入 user_id
      },
      {
        onConflict: "creem_customer_id",
        ignoreDuplicates: false,
        // 冲突时：只更新基本信息字段；
        // user_id 用下面的二次补丁处理，避免覆盖已绑定的值
      },
    )
    .select("user_id")
    .single();

  if (error) {
    console.error("[upsertCustomer]", error);
    return null;
  }

  // 二次补丁：若记录已存在但 user_id 为 null，且本次传入了 userId，则补填
  // 防止 upsert onConflict 在部分版本不回写 user_id
  if (!data?.user_id && params.userId) {
    const { data: patched } = await db
      .from("creem_customers")
      .update({ user_id: params.userId })
      .eq("creem_customer_id", params.creemCustomerId)
      .is("user_id", null) // 只在确实为 null 时更新，保留已绑定的值
      .select("user_id")
      .single();
    return patched?.user_id ?? params.userId;
  }

  return data?.user_id ?? null;
}

/**
 * 尝试记录 Webhook 事件。
 * - 如果 eventId 已存在且 processed=true → 返回 'already_processed'（幂等跳过）
 * - 如果 eventId 已存在但 processed=false → 返回 'processing'（重试场景）
 * - 如果 eventId 不存在 → 插入新记录，返回 'new'
 */
export async function tryRecordWebhookEvent(
  db: DB,
  eventId: string,
  eventType: string,
  webhookCreatedAt: number,
  payload: Record<string, unknown>,
): Promise<EventLogStatus> {
  // 查询是否已有记录
  const { data: existing } = await db
    .from("creem_webhook_events")
    .select("id, processed")
    .eq("creem_event_id", eventId)
    .maybeSingle();

  if (existing) {
    if (existing.processed) {
      return "already_processed";
    }
    // 已有记录但未处理（上次可能失败了），允许重试
    return "processing";
  }

  // 插入新事件记录
  const { error } = await db.from("creem_webhook_events").insert({
    creem_event_id: eventId,
    event_type: eventType,
    payload,
    processed: false,
    webhook_created_at: new Date(webhookCreatedAt).toISOString(),
  });

  if (error) {
    // 23505 = unique violation，说明并发写入，视为已存在
    if (error.code === "23505") {
      return "processing";
    }
    throw new Error(`Failed to record webhook event: ${error.message}`);
  }

  return "new";
}

export async function tryRecordSubscriptionWebhookEvent(
  db: DB,
  idempotencyKey: string,
  reason: string,
  creem_subscription_id: string,
  payload: Record<string, unknown>,
): Promise<EventLogStatus> {
  // 查询是否已有记录
  const { data: existing } = await db
    .from("creem_subscription_events")
    .select("id, processed")
    .eq("id", idempotencyKey)
    .single();

  if (existing) {
    if (existing.processed) {
      return "already_processed";
    }
    // 已有记录但未处理（上次可能失败了），允许重试
    return "processing";
  }

  // 插入新事件记录
  const { error } = await db.from("creem_subscription_events").insert({
    id: idempotencyKey,
    reason: reason,
    creem_subscription_id: creem_subscription_id,
    payload: payload,
    processed: false,
  });

  if (error) {
    if (error.code === "23505") {
      return "processing";
    }
    throw new Error(`Failed to record webhook event: ${error.message}`);
  }

  return "new";
}

/**
 * 将事件标记为处理成功
 */
export async function markEventProcessed(db: DB, eventId: string) {
  const { error } = await db
    .from("creem_webhook_events")
    .update({
      processed: true,
      processed_at: new Date().toISOString(),
      error: null,
    })
    .eq("creem_event_id", eventId);

  if (error) {
    console.error(`[markEventProcessed] Failed for ${eventId}:`, error);
  }
}

/**
 * 将事件标记为处理失败（记录错误，便于排查和手动重试）
 */
export async function markEventFailed(
  db: DB,
  eventId: string,
  errorMsg: string,
) {
  await db
    .from("creem_webhook_events")
    .update({ error: errorMsg })
    .eq("creem_event_id", eventId);
  await db.rpc("increment_retry_count", { p_event_id: eventId }); // 可选：增加重试计数，便于监控和自动重试策略
}

/**
 * 将事件标记为处理成功
 */
export async function markSubscriptionEventProcessed(
  db: DB,
  idempotencyKey: string,
) {
  const { error } = await db
    .from("creem_subscription_events")
    .update({
      processed: true,
      processed_at: new Date().toISOString(),
    })
    .eq("id", idempotencyKey);

  if (error) {
    console.error(
      `[markSubscriptionEventProcessed] Failed for ${idempotencyKey}:`,
      error,
    );
  }
}

/**
 * 将事件标记为处理失败（记录错误，便于排查和手动重试）
 */
export async function markSubscriptionEventFailed(
  db: DB,
  idempotencyKey: string,
  errorMsg?: string,
) {
  await db.rpc("increment_subscription_retry_count", {
    idempotencyKey: idempotencyKey,
  });
  if (errorMsg) {
    console.warn(
      `[markSubscriptionEventFailed] Error logged for ${idempotencyKey}:`,
      errorMsg,
    );
  }
}
