-- Transactional outbox for handing accepted jobs to a private worker.
-- Apply after 001_generation_records.sql using a trusted migration role.
CREATE TABLE IF NOT EXISTS generation_job_outbox (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL UNIQUE REFERENCES generation_jobs(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('submit_generation')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'manual_review')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  lease_token uuid,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'processing' AND locked_at IS NOT NULL AND lease_token IS NOT NULL) OR status <> 'processing')
);
CREATE INDEX IF NOT EXISTS generation_job_outbox_claim_idx
  ON generation_job_outbox(status, available_at, created_at);
ALTER TABLE generation_job_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE generation_job_outbox FROM PUBLIC;
