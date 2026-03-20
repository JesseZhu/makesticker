-- ============================================================
-- Core Database Schema (Non-Creem Tables)
-- ============================================================

-- ── 1. profiles ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id                   UUID        PRIMARY KEY,
  email                TEXT,
  credits              INTEGER     NOT NULL DEFAULT 5,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  plan                 TEXT        NOT NULL DEFAULT 'basic',
  subscription_ends_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_pkey          ON public.profiles (id);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_key    ON public.profiles (email);

-- ── 2. check_ins ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.check_ins (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL,
  check_in_date   DATE        NOT NULL DEFAULT CURRENT_DATE,
  credits_earned  INTEGER     NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS check_ins_pkey                       ON public.check_ins (id);
CREATE UNIQUE INDEX IF NOT EXISTS check_ins_user_id_check_in_date_key ON public.check_ins (user_id, check_in_date);
CREATE INDEX IF NOT EXISTS idx_check_ins_user_date                    ON public.check_ins (user_id, check_in_date DESC);

-- ── 3. memes ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.memes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL,
  original_url  TEXT,
  style         TEXT        NOT NULL,
  prompt        TEXT,
  captions      JSONB,
  generated_url TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS memes_pkey ON public.memes (id);

-- ── 4. transactions ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transactions (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL,
  credit_change INTEGER     NOT NULL,
  source_type  TEXT        DEFAULT 'success',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  expires_at   TIMESTAMPTZ,
  remaining    INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS transactions_pkey ON public.transactions (id);

-- ── 5. RLS Policies ─────────────────────────────────────────
ALTER TABLE public.check_ins    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- check_ins
CREATE POLICY "Users can view own check_ins" ON public.check_ins
  FOR SELECT USING (auth.uid() = user_id);

-- memes
CREATE POLICY "Users can view own memes" ON public.memes
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own memes" ON public.memes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- profiles
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

-- transactions
CREATE POLICY "Users can view own transactions" ON public.transactions
  FOR SELECT USING (auth.uid() = user_id);

-- ── 6. Triggers ─────────────────────────────────────────────
-- handle_new_user trigger on auth.users (new user signup → insert signup_bonus transaction)
-- Note: apply manually via Supabase Dashboard → Database → Triggers
