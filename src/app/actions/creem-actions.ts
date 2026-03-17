"use server";

import { createClient } from "@/utils/supabase/server";
import { getProducts } from "@/lib/creem";

/**
 * 获取产品列表：适配首页 Pricing 展示
 */
export async function getCreemProductsAction() {
  try {
    const rawResponse = await getProducts();
    
    // SDK 风格提取：锁定 items 字段
    const productList = rawResponse.items || [];
    
    console.log(`[Creem Action] Successfully synced ${productList.length} products.`);
    return { success: true, products: productList };
  } catch (error: any) {
    console.error("Creem fetch error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * 创建支付跳转链接：符合 @creem_io/nextjs 路由规范
 */
export async function createCheckoutAction(productId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return { success: false, error: "Authentication required" };

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  
  // 指向官方 Checkout 路由处理器 (src/app/api/checkout/route.ts)
  const checkoutUrl = `${baseUrl}/api/checkout?productId=${productId}&referenceId=${user.id}`;

  return { success: true, checkoutUrl };
}
