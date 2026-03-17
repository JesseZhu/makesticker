"use server";

import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

export async function checkInAction() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not logged in" };

  try {
    // 每次核心操作前刷新过期状态
    await supabase.rpc('refresh_user_credits', { user_uuid: user.id });

    const { data, error } = await supabase.rpc('check_in', { user_uuid: user.id });
    if (error) throw error;
    
    revalidatePath("/");
    revalidatePath("/profile");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getCheckInStatus() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  // 刷新过期积分
  await supabase.rpc('refresh_user_credits', { user_uuid: user.id });

  const today = new Date().toISOString().split('T')[0];
  const { count } = await supabase
    .from('transactions')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('status', 'check_in')
    .gte('created_at', today);

  return (count || 0) > 0;
}

export async function getTransactionsAction(page: number = 0, pageSize: number = 10) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  // 刷新过期积分
  await supabase.rpc('refresh_user_credits', { user_uuid: user.id });

  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize - 1);

  if (error) {
    console.error("Fetch transactions error:", error);
    return [];
  }
  return data;
}
