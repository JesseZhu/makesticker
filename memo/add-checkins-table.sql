-- 创建签到历史表
CREATE TABLE IF NOT EXISTS public.check_ins (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  check_in_date DATE NOT NULL DEFAULT CURRENT_DATE,
  credits_earned INTEGER DEFAULT 1 NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(user_id, check_in_date) -- 每天只能签到一次
);

-- 开启行级安全策略
ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;

-- RLS 策略：用户只能查看自己的签到记录
CREATE POLICY "Users can view own check_ins" ON public.check_ins
  FOR SELECT USING (auth.uid() = user_id);

-- 创建索引提升查询性能
CREATE INDEX IF NOT EXISTS idx_check_ins_user_date ON public.check_ins(user_id, check_in_date DESC);

-- 更新签到函数，使用新的 check_ins 表
CREATE OR REPLACE FUNCTION public.check_in(user_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  today_date DATE := CURRENT_DATE;
  existing_check_in UUID;
BEGIN
  -- 检查今天是否已签到
  SELECT id INTO existing_check_in
  FROM public.check_ins
  WHERE user_id = user_uuid AND check_in_date = today_date;

  IF existing_check_in IS NOT NULL THEN
    RAISE EXCEPTION 'Already checked in today';
  END IF;

  -- 增加积分
  UPDATE public.profiles
  SET credits = credits + 1
  WHERE id = user_uuid;

  -- 记录签到
  INSERT INTO public.check_ins (user_id, check_in_date, credits_earned)
  VALUES (user_uuid, today_date, 1);

  -- 记录积分变动流水（可选，保留历史）
  INSERT INTO public.transactions (user_id, credit_change, status)
  VALUES (user_uuid, 1, 'check_in');

  RETURN 1;
END;
$$ LANGUAGE plpgsql;

-- 创建查询用户签到状态的函数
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
  -- 检查今天是否签到
  SELECT EXISTS(
    SELECT 1 FROM public.check_ins
    WHERE user_id = user_uuid AND check_in_date = today_date
  ) INTO has_checked_in;

  -- 获取最近签到日期
  SELECT MAX(check_in_date) INTO last_check_in
  FROM public.check_ins WHERE user_id = user_uuid;

  -- 获取总签到次数
  SELECT COUNT(*) INTO total_count
  FROM public.check_ins WHERE user_id = user_uuid;

  -- 计算当前连续签到天数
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

  -- 计算最长连续签到天数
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
