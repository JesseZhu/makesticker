import { Checkout } from "@creem_io/nextjs";

/**
 * Creem Checkout 路由
 * 使用 @creem_io/nextjs SDK 处理 checkout session 创建
 */
export const GET = Checkout({
  apiKey: process.env.CREEM_API_KEY!,
  testMode: process.env.CREEM_Test_Mode === "true", // 强制使用测试模式
  defaultSuccessUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/profile?status=success`,
});
