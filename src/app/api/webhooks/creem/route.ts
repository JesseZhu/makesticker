import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Creem Webhook 处理器
 * POST https://loc-strategy-preference-librarian.trycloudflare.com/api/webhooks/creem
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,

  // 支付成功逻辑
  onGrantAccess: async ({ customer, metadata, referenceId }) => {
    // 打印完整 payload 用于调试
    console.log("[Creem Webhook] Full payload:", JSON.stringify({ customer, metadata, referenceId }, null, 2));

    // 尝试多种方式获取 userId
    let userId: string | null = null;

    // 方式 1: 从 referenceId（checkout URL 传入的 user.id）
    if (referenceId) {
      userId = referenceId;
      console.log("[Creem Webhook] Using referenceId:", userId);
    }

    // 方式 2: 从 metadata.userId
    if (!userId && metadata) {
      userId = (metadata as any)?.userId || null;
      if (userId) console.log("[Creem Webhook] Using metadata.userId:", userId);
    }

    // 方式 3: 从 metadata.referenceId
    if (!userId && metadata) {
      userId = (metadata as any)?.referenceId || null;
      if (userId) console.log("[Creem Webhook] Using metadata.referenceId:", userId);
    }

    // 方式 4: 通过 customer.email 查找用户
    if (!userId && customer?.email) {
      console.log("[Creem Webhook] Trying to find user by email:", customer.email);
      const supabase = createAdminClient();
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', customer.email)
        .single();

      if (profile) {
        userId = profile.id;
        console.log("[Creem Webhook] Found user by email:", userId);
      }
    }

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId from any source");
      return;
    }

    // 获取产品名称判断积分
    const productName = (metadata as any)?.productName?.toLowerCase() || "";
    let itemType: 'pro' | 'one_time' = 'one_time';
    let creditsToAdd = 50;

    if (productName.includes("pro")) {
      itemType = 'pro';
      creditsToAdd = 300;
    }

    console.log(`[Creem Webhook] Processing payment for user ${userId}, credits: ${creditsToAdd}`);

    // 使用 admin client 增加积分
    const supabase = createAdminClient();
    const { error } = await supabase.rpc('process_payment', {
      user_uuid: userId,
      item_type: itemType,
      amount_credits: creditsToAdd
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
    } else {
      console.log(`[Creem Webhook] Successfully granted ${creditsToAdd} credits to ${userId}`);
    }
  },

  // 取消订阅或退款
  onRevokeAccess: async ({ customer, referenceId }) => {
    console.log(`[Creem Webhook] Access revoked for ${referenceId || customer?.email}`);
    // 可添加降级逻辑
  }
});
