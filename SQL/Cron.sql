-- ============================================================
-- Cron Jobs — 定时任务
-- 需要先在 Supabase Dashboard → Database → Extensions 启用 pg_cron
-- ============================================================

-- ── cleanup_expired_credits ──────────────────────────────────
-- 每天凌晨执行：将过期积分的 remaining 设为 0，同步更新 profiles.credits
CREATE OR REPLACE FUNCTION public.cleanup_expired_credits()
RETURNS VOID AS $$
DECLARE
  affected_users UUID[];
BEGIN
  -- 将所有过期积分的 remaining 设为 0
  UPDATE public.transactions
  SET remaining = 0
  WHERE expires_at < NOW()
    AND remaining > 0
    AND expires_at IS NOT NULL;

  -- 同步更新所有受影响用户的 profiles.credits
  UPDATE public.profiles
  SET credits = (
    SELECT COALESCE(SUM(remaining), 0)
    FROM public.transactions
    WHERE user_id = profiles.id AND remaining > 0
  )
  WHERE id IN (
    SELECT DISTINCT user_id FROM public.transactions
    WHERE expires_at < NOW() AND remaining > 0 AND expires_at IS NOT NULL
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 注册定时任务：每天凌晨 0:00 执行
SELECT cron.schedule(
  'cleanup-expired-credits',  -- 任务名
  '0 0 * * *',               -- cron 表达式
  $$ SELECT public.cleanup_expired_credits() $$
);
