-- 1. 扩展 profiles 表以支持套餐
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'basic' NOT NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS subscription_ends_at TIMESTAMP WITH TIME ZONE;

-- 2. 处理支付成功的函数
CREATE OR REPLACE FUNCTION public.process_payment(
  user_uuid UUID, 
  item_type TEXT, 
  amount_credits INTEGER
)
RETURNS VOID AS $$
BEGIN
  IF item_type = 'pro' THEN
    UPDATE public.profiles 
    SET plan = 'pro', 
        credits = credits + amount_credits,
        subscription_ends_at = now() + interval '1 month'
    WHERE id = user_uuid;
    
    INSERT INTO public.transactions (user_id, credit_change, status, expires_at)
    VALUES (user_uuid, amount_credits, 'subscription', now() + interval '1 month');
    
  ELSIF item_type = 'one_time' THEN
    UPDATE public.profiles 
    SET credits = credits + amount_credits
    WHERE id = user_uuid;
    
    -- 永久有效积分
    INSERT INTO public.transactions (user_id, credit_change, status)
    VALUES (user_uuid, amount_credits, 'top_up');
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
