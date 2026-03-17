import { Webhook } from "@creem_io/nextjs";
import { createClient } from "@/utils/supabase/server";

/**
 * 官方 Webhook 处理器：带签名校验和生命周期钩子
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,
  
  // 支付成功逻辑
  onGrantAccess: async ({ customer, metadata, referenceId }) => {
    const supabase = await createClient();
    const userId = referenceId || (metadata as any)?.userId;
    const productName = (metadata as any)?.productName?.toLowerCase() || "";

    if (!userId) {
      console.error("[Creem Webhook] Missing userId in grantAccess");
      return;
    }

    // 逻辑：判断套餐并增加积分
    let itemType: 'pro' | 'one_time' = 'one_time';
    let creditsToAdd = 50;

    if (productName.includes("pro")) {
      itemType = 'pro';
      creditsToAdd = 300;
    }

    const { error } = await supabase.rpc('process_payment', {
      user_uuid: userId,
      item_type: itemType,
      amount_credits: creditsToAdd
    });

    if (error) console.error("[Creem Webhook] DB Error:", error);
    else console.log(`[Creem Webhook] Granted ${creditsToAdd} credits to ${userId}`);
  },

  // 如果是取消订阅或退款
  onRevokeAccess: async ({ referenceId }) => {
    console.log(`[Creem Webhook] Access revoked for ${referenceId}`);
    // 这里可以处理降级为 Basic 的逻辑
  }
});
