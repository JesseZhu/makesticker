import { Webhook } from "@creem_io/nextjs";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Creem Webhook 处理器
 * POST https://loc-strategy-preference-librarian.trycloudflare.com/api/webhooks/creem
 */
export const POST = Webhook({
  webhookSecret: process.env.CREEM_WEBHOOK_SECRET!,

  // 支付成功逻辑
  onGrantAccess: async ({ customer, metadata, referenceId, webhookId }) => {
    console.log("[Creem Webhook] onGrantAccess - webhookId:", webhookId);

    // 幂等性检查：如果事件已处理，跳过
    const supabase = createAdminClient();
    const { data: existingEvent } = await supabase
      .from('webhook_events')
      .select('id')
      .eq('event_id', webhookId)
      .single();

    if (existingEvent) {
      console.log("[Creem Webhook] Event already processed, skipping:", webhookId);
      return;
    }

    // 记录事件（即使处理失败也记录，防止重复处理）
    await supabase.from('webhook_events').insert({
      event_id: webhookId,
      event_type: 'grant_access',
    });

    // 尝试多种方式获取 userId
    let userId: string | null = null;

    if (referenceId) {
      userId = referenceId;
    }

    if (!userId && metadata) {
      userId = (metadata as any)?.userId || null;
    }

    if (!userId && metadata) {
      userId = (metadata as any)?.referenceId || null;
    }

    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', customer.email)
        .single();

      if (profile) {
        userId = profile.id;
      }
    }

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    console.log("[Creem Webhook] Processing payment for user:", userId);

    // 处理支付
    const { error } = await supabase.rpc('process_payment', {
      user_uuid: userId,
      item_type: 'one_time',
      amount_credits: 50
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
    } else {
      console.log("[Creem Webhook] Successfully granted credits to", userId);
    }
  },

  // checkout 完成（一次性支付）
  onCheckoutCompleted: async ({ customer, metadata, referenceId, webhookId }) => {
    console.log("[Creem Webhook] onCheckoutCompleted - webhookId:", webhookId);

    const supabase = createAdminClient();

    // 幂等性检查
    const { data: existingEvent } = await supabase
      .from('webhook_events')
      .select('id')
      .eq('event_id', webhookId)
      .single();

    if (existingEvent) {
      console.log("[Creem Webhook] Event already processed, skipping:", webhookId);
      return;
    }

    await supabase.from('webhook_events').insert({
      event_id: webhookId,
      event_type: 'checkout_completed',
    });

    let userId: string | null = referenceId || (metadata as any)?.userId || (metadata as any)?.referenceId || null;

    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', customer.email)
        .single();

      if (profile) {
        userId = profile.id;
      }
    }

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    const { error } = await supabase.rpc('process_payment', {
      user_uuid: userId,
      item_type: 'one_time',
      amount_credits: 50
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
    } else {
      console.log("[Creem Webhook] Successfully granted credits to", userId);
    }
  },

  // 订阅激活
  onSubscriptionActive: async ({ customer, metadata, referenceId, webhookId }) => {
    console.log("[Creem Webhook] onSubscriptionActive - webhookId:", webhookId);

    const supabase = createAdminClient();

    // 幂等性检查
    const { data: existingEvent } = await supabase
      .from('webhook_events')
      .select('id')
      .eq('event_id', webhookId)
      .single();

    if (existingEvent) {
      console.log("[Creem Webhook] Event already processed, skipping:", webhookId);
      return;
    }

    await supabase.from('webhook_events').insert({
      event_id: webhookId,
      event_type: 'subscription_active',
    });

    let userId: string | null = referenceId || (metadata as any)?.userId || (metadata as any)?.referenceId || null;

    if (!userId && customer?.email) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', customer.email)
        .single();

      if (profile) {
        userId = profile.id;
      }
    }

    if (!userId) {
      console.error("[Creem Webhook] Could not determine userId");
      return;
    }

    const { error } = await supabase.rpc('process_payment', {
      user_uuid: userId,
      item_type: 'pro',
      amount_credits: 300
    });

    if (error) {
      console.error("[Creem Webhook] DB Error:", error);
    } else {
      console.log("[Creem Webhook] Successfully granted Pro credits to", userId);
    }
  },

  // 取消订阅
  onRevokeAccess: async ({ customer, referenceId }) => {
    console.log(`[Creem Webhook] Access revoked for ${referenceId || customer?.email}`);
  }
});
