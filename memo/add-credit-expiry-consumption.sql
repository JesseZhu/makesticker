-- 1. 添加 remaining 字段追踪每笔积分的剩余可用数量
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS remaining INTEGER;

-- 2. 为现有记录初始化 remaining（假设都未使用）
UPDATE public.transactions SET remaining = credit_change WHERE remaining IS NULL;

-- 3. 更新 process_payment：新增交易时同步初始化 remaining
-- 订阅
UPDATE public.transactions
SET remaining = credit_change
WHERE status = 'subscription' AND remaining IS NULL;

-- 充值（永久积分）
UPDATE public.transactions
SET remaining = credit_change
WHERE status = 'top_up' AND remaining IS NULL;

-- 签到
UPDATE public.transactions
SET remaining = credit_change
WHERE status = 'check_in' AND remaining IS NULL;

-- 注册赠送
UPDATE public.transactions
SET remaining = credit_change
WHERE status = 'signup_bonus' AND remaining IS NULL;

-- 过期记录
UPDATE public.transactions
SET remaining = 0
WHERE status = 'expired' AND remaining IS NULL;

-- 4. 重建 deduct_credits 函数：优先消耗快要过期的积分
CREATE OR REPLACE FUNCTION public.deduct_credits(user_uuid UUID, amount INTEGER)
RETURNS VOID AS $$
DECLARE
  remaining_to_deduct INTEGER := amount;
  tx RECORD;
BEGIN
  -- 检查总可用积分
  IF (SELECT COALESCE(SUM(remaining), 0) FROM public.transactions WHERE user_id = user_uuid AND remaining > 0) < amount THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  -- 按过期时间从近到远遍历（NULL 排最后 = 永久积分最后消耗）
  FOR tx IN
    SELECT id, remaining
    FROM public.transactions
    WHERE user_id = user_uuid
      AND remaining > 0
    ORDER BY
      CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END ASC,
      expires_at ASC
  LOOP
    IF remaining_to_deduct <= 0 THEN EXIT; END IF;

    IF tx.remaining >= remaining_to_deduct THEN
      UPDATE public.transactions SET remaining = remaining - remaining_to_deduct WHERE id = tx.id;
      remaining_to_deduct := 0;
    ELSE
      remaining_to_deduct := remaining_to_deduct - tx.remaining;
      UPDATE public.transactions SET remaining = 0 WHERE id = tx.id;
    END IF;
  END LOOP;

  -- 更新用户总积分
  UPDATE public.profiles SET credits = credits - amount WHERE id = user_uuid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. 确保 remaining 不为负
ALTER TABLE public.transactions ADD CONSTRAINT IF NOT EXISTS chk_remaining_non_negative CHECK (remaining >= 0);

-- 6. 更新 process_payment：新插入时同步设置 remaining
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

    INSERT INTO public.transactions (user_id, credit_change, remaining, status, expires_at)
    VALUES (user_uuid, amount_credits, amount_credits, 'subscription', now() + interval '1 month');

  ELSIF item_type = 'one_time' THEN
    UPDATE public.profiles
    SET credits = credits + amount_credits
    WHERE id = user_uuid;

    INSERT INTO public.transactions (user_id, credit_change, remaining, status)
    VALUES (user_uuid, amount_credits, amount_credits, 'top_up');
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. 更新 check_in：新插入时同步设置 remaining
CREATE OR REPLACE FUNCTION public.check_in(user_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  today_count INTEGER;
BEGIN
  SELECT count(*) INTO today_count
  FROM public.transactions
  WHERE user_id = user_uuid
    AND status = 'check_in'
    AND created_at::date = CURRENT_DATE;

  IF today_count > 0 THEN
    RAISE EXCEPTION 'Already checked in today';
  END IF;

  UPDATE public.profiles SET credits = credits + 1 WHERE id = user_uuid;

  INSERT INTO public.transactions (user_id, credit_change, remaining, status, expires_at)
  VALUES (user_uuid, 1, 1, 'check_in', now() + interval '30 days');

  RETURN 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. 更新 handle_new_user：新插入时同步设置 remaining
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, credits) VALUES (new.id, new.email, 5);

  INSERT INTO public.transactions (user_id, credit_change, remaining, status, expires_at)
  VALUES (new.id, 5, 5, 'signup_bonus', now() + interval '30 days');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. 更新 refresh_user_credits：重置已过期积分的 remaining
CREATE OR REPLACE FUNCTION public.refresh_user_credits(user_uuid UUID)
RETURNS VOID AS $$
DECLARE
  expired_amount INTEGER;
BEGIN
  -- 标记已过期积分的 remaining 为 0
  UPDATE public.transactions
  SET remaining = 0
  WHERE user_id = user_uuid
    AND expires_at < now()
    AND remaining > 0;

  -- 计算应扣除的过期积分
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
    GREATEST(0, (eg.total - aer.total - total_spent.total)) INTO expired_amount
  FROM expired_gains eg, already_expired_records aer, total_spent;

  IF expired_amount > 0 THEN
    UPDATE public.profiles SET credits = GREATEST(0, credits - expired_amount) WHERE id = user_uuid;
    INSERT INTO public.transactions (user_id, credit_change, remaining, status)
    VALUES (user_uuid, -expired_amount, 0, 'expired');
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

