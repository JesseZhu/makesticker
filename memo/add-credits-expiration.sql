-- 1. 增加过期时间字段
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;

-- 2. 更新签到函数：设置 30 天过期
CREATE OR REPLACE FUNCTION public.check_in(user_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  today_count INTEGER;
BEGIN
  SELECT count(*) INTO today_count FROM public.transactions
  WHERE user_id = user_uuid AND status = 'check_in' AND created_at::date = CURRENT_DATE;

  IF today_count > 0 THEN RAISE EXCEPTION 'Already checked in today'; END IF;

  UPDATE public.profiles SET credits = credits + 1 WHERE id = user_uuid;

  INSERT INTO public.transactions (user_id, credit_change, status, expires_at)
  VALUES (user_uuid, 1, 'check_in', now() + interval '30 days');

  RETURN 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. 更新注册函数：设置 30 天过期
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, credits) VALUES (new.id, new.email, 5);
  
  INSERT INTO public.transactions (user_id, credit_change, status, expires_at)
  VALUES (new.id, 5, 'signup_bonus', now() + interval '30 days');
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. 核心逻辑：刷新并扣除过期积分
CREATE OR REPLACE FUNCTION public.refresh_user_credits(user_uuid UUID)
RETURNS VOID AS $$
DECLARE
  expired_amount INTEGER;
BEGIN
  -- 逻辑说明：
  -- 找出所有过期的 Gain (signup/checkin)，减去已经由于过期扣除的部分，
  -- 且考虑到部分过期的积分可能已经被用户消耗掉了（消费优先扣除即将过期的积分）。
  
  WITH expired_gains AS (
    SELECT COALESCE(SUM(credit_change), 0) as total FROM public.transactions
    WHERE user_id = user_uuid AND expires_at < now() AND credit_change > 0
  ),
  already_expired_records AS (
    SELECT COALESCE(SUM(ABS(credit_change)), 0) as total FROM public.transactions
    WHERE user_id = user_uuid AND status = 'expired'
  ),
  total_spent AS (
    SELECT COALESCE(SUM(ABS(credit_change)), 0) as total FROM public.transactions
    WHERE user_id = user_uuid AND credit_change < 0 AND status != 'expired'
  )
  SELECT 
    -- 真正的过期扣除额 = (已过期的总赠送) - (已标记过期的) - (在过期前已被消费掉的)
    GREATEST(0, (eg.total - aer.total - total_spent.total)) INTO expired_amount
  FROM expired_gains eg, already_expired_records aer, total_spent;

  IF expired_amount > 0 THEN
    UPDATE public.profiles SET credits = GREATEST(0, credits - expired_amount) WHERE id = user_uuid;
    INSERT INTO public.transactions (user_id, credit_change, status)
    VALUES (user_uuid, -expired_amount, 'expired');
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
