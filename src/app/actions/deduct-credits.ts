"use server";

import { createClient } from "@/utils/supabase/server";

/**
 * 原子性扣减用户积分（生成前调用，防止并发超扣）
 * amount: 扣减积分数量，默认 2
 * 若积分不足或 RPC 失败，返回 success: false
 */
export async function deductCreditsAction(amount = 2) {
  const supabase = await createClient();

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "User not authenticated" };
    }

    const { error: creditError } = await supabase.rpc("deduct_credits", {
      user_uuid: user.id,
      amount,
    });

    if (creditError) {
      return { success: false, error: "Insufficient credits" };
    }

    await supabase.from("transactions").insert({
      user_id: user.id,
      credit_change: -amount,
      status: "generation",
    });

    const { data: profile } = await supabase
      .from("profiles")
      .select("credits")
      .eq("id", user.id)
      .single();

    return { success: true, remainingCredits: profile?.credits ?? 0 };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * 回滚积分（生成失败时调用，将已扣积分退还）
 * amount: 退还积分数量，默认 2
 */
export async function refundCreditsAction(amount = 2) {
  const supabase = await createClient();

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "User not authenticated" };
    }

    // 直接加回积分
    const { error } = await supabase.rpc("add_credits", {
      user_uuid: user.id,
      amount,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
