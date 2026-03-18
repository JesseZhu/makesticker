"use server";

import { createAdminClient } from "@/utils/supabase/admin";

/**
 * 补偿机制：检查支付状态并发放权益
 * 当用户从 Creem 返回但 webhook 未成功时调用
 *
 * @param checkoutId - Creem checkout ID
 * @param userId - 用户 ID
 * @param credits - 应发放的积分
 */
export async function verifyAndGrantCredits(
  checkoutId: string,
  userId: string,
  credits: number
) {
  const supabase = createAdminClient();

  // 1. 检查是否已处理过（通过 checkout_id 或 webhook event_id）
  const { data: existingEvent } = await supabase
    .from('webhook_events')
    .select('id')
    .eq('checkout_id', checkoutId)
    .single();

  if (existingEvent) {
    console.log("[Compensation] Already processed checkout:", checkoutId);
    return { success: true, alreadyProcessed: true };
  }

  // 2. 记录事件
  const { error: insertError } = await supabase.from('webhook_events').insert({
    event_id: checkoutId,
    event_type: 'compensation',
    user_id: userId,
    checkout_id: checkoutId,
  });

  if (insertError) {
    console.error("[Compensation] Failed to record event:", insertError);
  }

  // 3. 发放积分
  const { error: rpcError } = await supabase.rpc('process_payment', {
    user_uuid: userId,
    item_type: 'one_time',
    amount_credits: credits,
  });

  if (rpcError) {
    console.error("[Compensation] Failed to grant credits:", rpcError);
    return { success: false, error: rpcError.message };
  }

  console.log("[Compensation] Successfully granted", credits, "credits to", userId);
  return { success: true, alreadyProcessed: false, credits };
}

/**
 * 检查并修复用户积分
 * 管理员可调用的修复接口
 */
export async function checkAndFixCredits(userId: string) {
  const supabase = createAdminClient();

  // 获取用户当前积分和交易记录
  const { data: profile } = await supabase
    .from('profiles')
    .select('credits, email')
    .eq('id', userId)
    .single();

  const { data: transactions } = await supabase
    .from('transactions')
    .select('credit_change')
    .eq('user_id', userId);

  if (!profile || !transactions) {
    return { success: false, error: 'User not found' };
  }

  // 计算理论积分（初始5 + 所有变动）
  const initialCredits = 5;
  const totalChange = transactions.reduce((sum, tx) => sum + tx.credit_change, 0);
  const expectedCredits = initialCredits + totalChange;

  const actualCredits = profile.credits;
  const diff = expectedCredits - actualCredits;

  if (diff !== 0) {
    // 修复积分差异
    await supabase.rpc('refresh_user_credits', { user_uuid: userId });
    console.log(`[CreditFix] Fixed ${diff} credits for user ${userId}`);
    return { success: true, fixed: true, diff };
  }

  return { success: true, fixed: false, diff: 0 };
}
