-- 1. 更新新用户触发器：注册时同时插入一条交易记录
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, credits)
  VALUES (new.id, new.email, 5);
  
  -- 记录初始赠送（30天有效期）
  INSERT INTO public.transactions (user_id, credit_change, status, expires_at)
  VALUES (new.id, 5, 'signup_bonus', now() + interval '30 days');
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. 创建签到函数
CREATE OR REPLACE FUNCTION public.check_in(user_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  today_count INTEGER;
BEGIN
  -- 检查今天是否已签到
  SELECT count(*) INTO today_count
  FROM public.transactions
  WHERE user_id = user_uuid 
    AND status = 'check_in'
    AND created_at >= CURRENT_DATE;

  IF today_count > 0 THEN
    RAISE EXCEPTION 'Already checked in today';
  END IF;

  -- 增加积分
  UPDATE public.profiles
  SET credits = credits + 1
  WHERE id = user_uuid;

  -- 记录签到流水（30天有效期）
  INSERT INTO public.transactions (user_id, credit_change, status, expires_at)
  VALUES (user_uuid, 1, 'check_in', now() + interval '30 days');

  RETURN 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
