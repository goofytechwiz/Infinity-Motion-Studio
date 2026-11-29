-- Infinity Motion Studio durable production records (PostgreSQL)
-- Migration template only: NOT connected to the API and NOT applied to a database.
-- Run only after selecting an identity provider and mapping its verified subject to app_users.id.
-- All writes must occur through a trusted backend role; never expose service credentials to the browser.

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY,
  identity_issuer text NOT NULL,
  identity_subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (identity_issuer, identity_subject)
);

CREATE TABLE IF NOT EXISTS user_spend_policies (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  currency char(3) NOT NULL DEFAULT 'USD',
  daily_limit numeric(12, 4) NOT NULL DEFAULT 0 CHECK (daily_limit >= 0),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS generation_quotes (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  provider_id text NOT NULL,
  model_id text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  request_fingerprint text NOT NULL,
  amount numeric(12, 6) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL,
  billing_unit text NOT NULL,
  quantity numeric(12, 6) NOT NULL CHECK (quantity > 0),
  pricing_source text NOT NULL,
  priced_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > priced_at)
);
CREATE INDEX IF NOT EXISTS generation_quotes_user_expiry_idx
  ON generation_quotes(user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL UNIQUE REFERENCES generation_quotes(id),
  idempotency_key text NOT NULL,
  provider_id text NOT NULL,
  provider_request_id text,
  status text NOT NULL CHECK (status IN ('accepted', 'submitting', 'queued', 'running', 'completed', 'failed', 'cancelled', 'submission_unknown')),
  request_fingerprint text NOT NULL,
  safe_result jsonb,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key),
  UNIQUE (provider_id, provider_request_id)
);
CREATE INDEX IF NOT EXISTS generation_jobs_user_created_idx
  ON generation_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS generation_spend_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES generation_jobs(id) ON DELETE CASCADE,
  amount numeric(12, 6) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('reservation', 'final_charge', 'release', 'adjustment')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS generation_spend_user_created_idx
  ON generation_spend_ledger(user_id, created_at DESC);

-- Deployment checklist:
-- 1. Use a verified per-user identity token; never treat the shared API token as user identity.
-- 2. In one DB transaction, lock the user's spend policy, check today's reserved/charged total,
--    consume the unexpired quote, create the idempotent job and reserve its quoted amount.
-- 3. Commit before contacting the provider. Use an outbox/worker and provider idempotency where supported.
-- 4. If provider submission times out, mark submission_unknown and reconcile provider history;
--    do not blindly retry a potentially billable request.
-- 5. Reconcile actual billed usage, append ledger adjustments, and release unused reservations.
-- 6. Apply row-level security for the chosen database/identity provider and deny browser access
--    to service-role tables. This generic migration intentionally defines no provider-specific RLS.

-- Defense in depth: these tables are backend-owned. No browser-facing RLS policies
-- are created; with RLS enabled, ordinary roles see no rows unless a deliberate
-- policy is added. The API must connect using a private server-only database role.
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_spend_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE generation_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE generation_spend_ledger ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE app_users, user_spend_policies, generation_quotes,
  generation_jobs, generation_spend_ledger FROM PUBLIC;
