-- Webhook Events table for idempotency tracking
CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  user_id UUID,
  checkout_id TEXT,
  processed_at TIMESTAMPTZ DEFAULT now(),
  metadata JSONB DEFAULT '{}'::jsonb
);

-- Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_webhook_events_checkout_id ON webhook_events(checkout_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_user_id ON webhook_events(user_id);
