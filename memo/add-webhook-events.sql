-- Webhook 事件日志表 (幂等性核心)
DROP TABLE IF EXISTS public.webhook_events;
DROP TABLE IF EXISTS public.creem_webhook_events;

CREATE TABLE IF NOT EXISTS public.creem_webhook_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creem_event_id  TEXT UNIQUE NOT NULL,
  event_type      TEXT NOT NULL,
  payload         JSONB NOT NULL,
  processed       BOOLEAN NOT NULL DEFAULT FALSE,
  processed_at    TIMESTAMPTZ,
  error           TEXT,
  retry_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_creem_webhook_events_event_type ON creem_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_creem_webhook_events_event_id ON creem_webhook_events(creem_event_id);
