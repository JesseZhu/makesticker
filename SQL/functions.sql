-- ============================================================
-- Core Functions
-- ============================================================

-- ── check_in ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_in(user_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  today_date DATE := CURRENT_DATE;
  existing_check_in UUID;
BEGIN
  SELECT id INTO existing_check_in
  FROM public.check_ins
  WHERE user_id = user_uuid AND check_in_date = today_date;

  IF existing_check_in IS NOT NULL THEN
    RAISE EXCEPTION 'Already checked in today';
  END IF;

  UPDATE public.profiles
  SET credits = credits + 1
  WHERE id = user_uuid;

  INSERT INTO public.check_ins (user_id, check_in_date, credits_earned)
  VALUES (user_uuid, today_date, 1);

  INSERT INTO public.transactions (user_id, credit_change, remaining, source_type, expires_at)
  VALUES (user_uuid, 1, 1, 'check_in', now() + interval '30 days');

  RETURN 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── deduct_credits ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.deduct_credits(user_uuid UUID, amount INTEGER)
RETURNS VOID AS $$
DECLARE
  remaining_to_deduct INTEGER := amount;
  tx RECORD;
  sub_end TIMESTAMPTZ;
  sub_active BOOLEAN;
BEGIN
  IF (
    SELECT COALESCE(SUM(remaining), 0)
    FROM public.transactions
    WHERE user_id = user_uuid AND remaining > 0
  ) < amount THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  -- 查询用户订阅状态
  SELECT
    MAX(current_period_end) > NOW() OR MAX(current_period_end) IS NULL,
    MAX(status) IN ('active','trialing')
  INTO sub_end, sub_active
  FROM public.creem_subscriptions
  WHERE user_id = user_uuid;

  FOR tx IN
    SELECT id, remaining, source_type, expires_at FROM public.transactions
    WHERE user_id = user_uuid AND remaining > 0
    ORDER BY
      CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END ASC,
      expires_at ASC
  LOOP
    IF remaining_to_deduct <= 0 THEN
      EXIT;
    END IF;

    -- 订阅积分需检查订阅是否仍在有效期内
    IF tx.source_type = 'subscription' THEN
      IF NOT sub_active OR sub_end IS NULL OR sub_end <= NOW() THEN
        CONTINUE; -- 订阅已失效，跳过
      END IF;
    END IF;

    IF tx.remaining >= remaining_to_deduct THEN
      UPDATE public.transactions
      SET remaining = remaining - remaining_to_deduct
      WHERE id = tx.id;
      remaining_to_deduct := 0;
    ELSE
      remaining_to_deduct := remaining_to_deduct - tx.remaining;
      UPDATE public.transactions
      SET remaining = 0
      WHERE id = tx.id;
    END IF;
  END LOOP;

  UPDATE public.profiles
  SET credits = credits - amount
  WHERE id = user_uuid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── get_check_in_status ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_check_in_status(user_uuid UUID)
RETURNS JSONB AS $$
DECLARE
  today_date DATE := CURRENT_DATE;
  has_checked_in BOOLEAN;
  last_check_in DATE;
  total_count INTEGER;
  current_streak INTEGER;
  longest_streak INTEGER;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM public.check_ins
    WHERE user_id = user_uuid AND check_in_date = today_date
  ) INTO has_checked_in;

  SELECT MAX(check_in_date) INTO last_check_in
  FROM public.check_ins WHERE user_id = user_uuid;

  SELECT COUNT(*) INTO total_count
  FROM public.check_ins WHERE user_id = user_uuid;

  WITH consecutive_days AS (
    SELECT check_in_date,
           check_in_date - (ROW_NUMBER() OVER (ORDER BY check_in_date DESC))::int AS streak_group
    FROM public.check_ins
    WHERE user_id = user_uuid
  )
  SELECT COUNT(*) INTO current_streak
  FROM consecutive_days
  WHERE streak_group = (
    SELECT streak_group FROM consecutive_days
    WHERE check_in_date = today_date OR check_in_date = today_date - 1
    LIMIT 1
  );

  WITH streak_groups AS (
    SELECT
      check_in_date,
      check_in_date - (ROW_NUMBER() OVER (ORDER BY check_in_date))::int AS streak_id
    FROM public.check_ins
    WHERE user_id = user_uuid
  ),
  streak_lengths AS (
    SELECT COUNT(*) as length
    FROM streak_groups
    GROUP BY streak_id
  )
  SELECT COALESCE(MAX(length), 0) INTO longest_streak
  FROM streak_lengths;

  RETURN jsonb_build_object(
    'has_checked_in', has_checked_in,
    'last_check_in', last_check_in,
    'total_count', total_count,
    'current_streak', COALESCE(current_streak, 0),
    'longest_streak', longest_streak
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── handle_new_user ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.transactions (user_id, credit_change, remaining, source_type, expires_at)
  VALUES (NEW.id, 5, 5, 'signup_bonus', now() + interval '30 days');

  UPDATE public.profiles SET credits = 5 WHERE id = NEW.id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── process_payment ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.process_payment(
  user_uuid       UUID,
  item_type       TEXT,
  amount_credits  INTEGER,
  period_end_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
  IF item_type = 'pro' THEN
    UPDATE public.profiles
    SET plan = 'pro',
        credits = credits + amount_credits,
        subscription_ends_at = COALESCE(period_end_date, now() + interval '1 month')
    WHERE id = user_uuid;

    INSERT INTO public.transactions (user_id, credit_change, remaining, source_type, expires_at)
    VALUES (
      user_uuid,
      amount_credits,
      amount_credits,
      'subscription',
      COALESCE(period_end_date, now() + interval '1 month')
    );

  ELSIF item_type = 'one_time' THEN
    UPDATE public.profiles
    SET credits = credits + amount_credits
    WHERE id = user_uuid;

    INSERT INTO public.transactions (user_id, credit_change, remaining, source_type, expires_at)
    VALUES (
      user_uuid,
      amount_credits,
      amount_credits,
      'top_up',
      NULL
    );
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── refresh_user_credits ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.refresh_user_credits(user_uuid UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.profiles
  SET credits = COALESCE(
    (SELECT SUM(remaining) FROM public.transactions WHERE user_id = user_uuid AND remaining > 0),
    0
  )
  WHERE id = user_uuid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── increment_retry_count (webhook_events) ─────────────────────
CREATE OR REPLACE FUNCTION public.increment_retry_count(p_event_id TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.creem_webhook_events
  SET retry_count = COALESCE(retry_count, 0) + 1
  WHERE creem_event_id = p_event_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── increment_subscription_retry_count ─────────────────────────
CREATE OR REPLACE FUNCTION public.increment_subscription_retry_count(idempotencyKey TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.creem_subscription_events
  SET retry_count = COALESCE(retry_count, 0) + 1
  WHERE id = idempotencyKey;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── handle_subscription_revoke ─────────────────────────────────
-- 订阅撤销：有效期过后降级到 Basic，清零订阅积分
-- 幂等：已是 Basic 或订阅仍有效则跳过
CREATE OR REPLACE FUNCTION public.handle_subscription_revoke(
  p_user_id         UUID,
  p_subscription_id TEXT,
  p_reason          TEXT DEFAULT NULL,
  p_payload         JSONB DEFAULT '{}'
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_plan         TEXT;
  v_period_end   TIMESTAMPTZ;
BEGIN
  -- 查询用户当前 plan 和订阅到期时间
  SELECT plan, subscription_ends_at
  INTO v_plan, v_period_end
  FROM profiles
  WHERE id = p_user_id;

  -- 用户不存在
  IF v_plan IS NULL THEN
    RAISE NOTICE 'User % not found', p_user_id;
    RETURN;
  END IF;

  -- 已是 Basic，无需操作
  IF v_plan = 'basic' THEN
    RAISE NOTICE 'User % already on basic, skip', p_user_id;
    RETURN;
  END IF;

  -- 订阅仍在有效期内，不操作
  IF v_period_end IS NOT NULL AND v_period_end > NOW() THEN
    RAISE NOTICE 'Subscription for user % still active, skip', p_user_id;
    RETURN;
  END IF;

  -- 撤销订阅积分：将该用户所有订阅来源的积分 remaining 设为 0
  UPDATE public.transactions
  SET remaining = 0
  WHERE user_id = p_user_id
    AND source_type = 'subscription'
    AND remaining > 0;

  -- 降级到 Basic，同步 credits 为剩余可用积分（非订阅来源）
  UPDATE public.profiles
  SET plan = 'basic',
      subscription_ends_at = NULL,
      credits = COALESCE(
        (SELECT SUM(remaining)
         FROM public.transactions
         WHERE user_id = p_user_id AND remaining > 0),
        0
      )
  WHERE id = p_user_id;

  -- 记录撤销事件
  INSERT INTO public.creem_subscriptions_revoke_events
    (user_id, creem_subscription_id, reason, payload)
  VALUES
    (p_user_id, p_subscription_id, p_reason, p_payload);
END;
$$;
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ── add_credits (退款/回滚已扣积分) ─────────────────────────────
CREATE OR REPLACE FUNCTION public.add_credits(user_uuid UUID, amount INTEGER)
RETURNS VOID AS $$
BEGIN
  UPDATE public.profiles
  SET credits = credits + amount
  WHERE id = user_uuid;

  INSERT INTO public.transactions (user_id, credit_change, remaining, source_type)
  VALUES (user_uuid, amount, amount, 'refund');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── rls_auto_enable ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
RETURNS event_trigger AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT * FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
    IF cmd.schema_name IS NOT NULL
       AND cmd.schema_name IN ('public')
       AND cmd.schema_name NOT IN ('pg_catalog','information_schema')
       AND cmd.schema_name NOT LIKE 'pg_toast%'
       AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
    ELSE
      RAISE LOG 'rls_auto_enable: skip % (system schema)', cmd.object_identity;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;
