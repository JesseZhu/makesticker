-- Active: 1760407075438@@127.0.0.1@5432@commonDB
-- ============================================================
-- Creem Payment Integration — Supabase Schema
-- 执行顺序：schema.sql → functions.sql
-- ============================================================

-- 1. 客户表
CREATE TABLE IF NOT EXISTS creem_customers (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creem_customer_id TEXT        UNIQUE NOT NULL,
  user_id           UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  email             TEXT        NOT NULL,
  name              TEXT,
  country           TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. 一次性购买订单表
CREATE TABLE IF NOT EXISTS creem_orders (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creem_order_id    TEXT        UNIQUE NOT NULL,
  creem_customer_id TEXT        NOT NULL,
  user_id           UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  product_id        TEXT        NOT NULL,
  product_name      TEXT,
  amount            INTEGER     NOT NULL,
  currency          TEXT        NOT NULL DEFAULT 'USD',
  status            TEXT        NOT NULL DEFAULT 'pending',
  -- pending | completed | refunded | disputed
  checkout_id       TEXT,
  metadata          JSONB       NOT NULL DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. 订阅订单表
CREATE TABLE IF NOT EXISTS creem_subscriptions (
  id                     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creem_subscription_id  TEXT        NOT NULL,
  uni                    TEXT        NOT NULL,
  reason                TEXT,
  creem_customer_id      TEXT        NOT NULL,
  user_id                UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  product_id             TEXT        NOT NULL,
  product_name           TEXT,
  status                 TEXT        NOT NULL DEFAULT 'active',
  -- active | trialing | past_due | canceled | expired | paused | scheduled_cancel
  billing_period         TEXT,
  current_period_start   TIMESTAMPTZ,
  current_period_end     TIMESTAMPTZ,
  cancel_at_period_end   BOOLEAN     NOT NULL DEFAULT FALSE,
  canceled_at            TIMESTAMPTZ,
  trial_end              TIMESTAMPTZ,
  metadata               JSONB       NOT NULL DEFAULT '{}',
  processed              BOOLEAN     NOT NULL DEFAULT FALSE,
  processed_at           TIMESTAMPTZ,
  retry_count            INTEGER     NOT NULL DEFAULT 0,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT creem_subscriptions_uni_key UNIQUE (uni)
);

-- 4. Webhook 事件幂等日志
CREATE TABLE IF NOT EXISTS creem_webhook_events (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  creem_event_id TEXT        UNIQUE NOT NULL,   -- 幂等键
  event_type     TEXT        NOT NULL,
  payload        JSONB       NOT NULL,
  processed      BOOLEAN     NOT NULL DEFAULT FALSE,
  processed_at   TIMESTAMPTZ,
  error          TEXT,
  retry_count    INTEGER     NOT NULL DEFAULT 0,
  webhook_created_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. subscription 事件幂等日志
CREATE TABLE IF NOT EXISTS creem_subscription_events (
  -- 主键，即我们拼装出来的 幂等键 (Idempotency Key)
  id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,   -- 记录事件类型/原因，例如 'subscription_paid'
  creem_subscription_id TEXT,   -- 关联的订阅 ID 或订单 ID，方便日后按用户或订阅反查
  payload JSONB,   -- 保存完整的 webhook 原始数据，用 JSONB 格式方便日后查询特定字段
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),  -- 记录处理时间
  processed      BOOLEAN     NOT NULL DEFAULT FALSE,
  retry_count    INTEGER     NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS creem_subscription_revoke_events (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID        NOT NULL,
  creem_subscription_id    TEXT,
  reason                   TEXT,
  payload                  JSONB,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 索引 ──────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_creem_customers_user_id       ON creem_customers(user_id);
CREATE INDEX IF NOT EXISTS idx_creem_customers_email         ON creem_customers(email);
CREATE INDEX IF NOT EXISTS idx_creem_orders_user_id          ON creem_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_creem_orders_status           ON creem_orders(status);
CREATE INDEX IF NOT EXISTS idx_creem_subs_user_id            ON creem_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_creem_subs_status             ON creem_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_webhook_events_type           ON creem_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_events_processed      ON creem_webhook_events(processed);
CREATE INDEX IF NOT EXISTS idx_webhook_events_created        ON creem_webhook_events(created_at DESC);
CREATE INDEX idx_creem_subscription_events_sub_id ON creem_subscription_events(creem_subscription_id);

-- ── updated_at 自动触发器 ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

CREATE TRIGGER trg_creem_customers_upd     BEFORE UPDATE ON creem_customers     FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_creem_orders_upd        BEFORE UPDATE ON creem_orders        FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_creem_subscriptions_upd BEFORE UPDATE ON creem_subscriptions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── Row Level Security ────────────────────────────────────────────
ALTER TABLE creem_customers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE creem_orders             ENABLE ROW LEVEL SECURITY;
ALTER TABLE creem_subscriptions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE creem_webhook_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE creem_subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE creem_subscription_revoke_events ENABLE ROW LEVEL SECURITY;

-- 用户只能读自己的数据
CREATE POLICY "own_customers"    ON creem_customers          FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "own_orders"       ON creem_orders             FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "own_subs"         ON creem_subscriptions      FOR SELECT USING (auth.uid() = user_id);

-- Webhook 事件表仅 service_role 可操作
CREATE POLICY "service_webhook_events" ON creem_webhook_events
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "service_subscription_events" ON creem_subscription_events
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "service_subscription_revoke_events" ON creem_subscription_revoke_events
  FOR ALL USING (auth.role() = 'service_role');