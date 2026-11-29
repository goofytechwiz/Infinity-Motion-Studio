-- Idempotent terminal settlement record for generation spend.
-- Apply after 001_generation_records.sql using a trusted migration role.
CREATE TABLE IF NOT EXISTS generation_job_settlements (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL UNIQUE REFERENCES generation_jobs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('completed', 'failed')),
  reserved_amount numeric(12, 6) NOT NULL CHECK (reserved_amount >= 0),
  actual_amount numeric(12, 6) NOT NULL CHECK (actual_amount >= 0),
  currency char(3) NOT NULL,
  settled_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((outcome = 'failed' AND actual_amount = 0) OR outcome = 'completed')
);
CREATE INDEX IF NOT EXISTS generation_job_settlements_user_settled_idx
  ON generation_job_settlements(user_id, settled_at DESC);
ALTER TABLE generation_job_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE generation_job_settlements FROM PUBLIC;
