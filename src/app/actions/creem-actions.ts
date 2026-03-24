"use server";

/**
 * 创建支付跳转链接
 * 使用 @creem_io/nextjs SDK 的 Checkout 路由
 *
 * URL 参数传递给 /api/checkout:
 *   - productId: 产品 ID
 *   - referenceId: 用户 ID (用于 webhook 识别用户)
 *   - customer: JSON 格式 { email: string }
 *   - metadata: JSON 格式 { userId, userEmail }
 */
export async function createCheckoutAction(
  productId: string,
  referenceId: string,
  email: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

  // 构建 checkout URL，传递用户信息
  const params = new URLSearchParams({
    productId,
    referenceId,
    customer: JSON.stringify({ email }),
    metadata: JSON.stringify({
      userId: referenceId,
      userEmail: email,
    }),
  });

  const checkoutUrl = `${baseUrl}/api/checkout?${params.toString()}`;

  console.log(`[Creem Action] Creating checkout URL for product: ${productId}, user: ${referenceId}`);

  return { success: true, checkoutUrl };
}
