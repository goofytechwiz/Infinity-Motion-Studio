-- Cross-device sync safety: idempotent mutation receipts and per-device cursors.
-- Template only. Apply after 004_cloud_workspace.sql during a reviewed migration.
-- These records are backend-owned; clients never choose owner_id.
CREATE TABLE IF NOT EXISTS studio_sync_devices (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'My device' CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_acknowledged_sequence bigint NOT NULL DEFAULT 0 CHECK (last_acknowledged_sequence >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, owner_id)
);
CREATE INDEX IF NOT EXISTS studio_sync_devices_owner_seen_idx ON studio_sync_devices(owner_id, last_seen_at DESC);
CREATE TABLE IF NOT EXISTS studio_sync_mutations (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  client_mutation_id uuid NOT NULL,
  project_id uuid NOT NULL,
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'processing' CHECK (state IN ('processing', 'completed', 'reconciliation_required')),
  result_revision bigint CHECK (result_revision IS NULL OR result_revision > 0),
  result_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  FOREIGN KEY (project_id, owner_id) REFERENCES studio_projects(id, owner_id) ON DELETE CASCADE,
  UNIQUE (owner_id, client_mutation_id),
  CHECK ((state = 'completed' AND result_revision IS NOT NULL AND completed_at IS NOT NULL) OR state <> 'completed')
);
CREATE INDEX IF NOT EXISTS studio_sync_mutations_project_created_idx ON studio_sync_mutations(project_id, created_at DESC);
ALTER TABLE studio_sync_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_sync_mutations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE studio_sync_devices, studio_sync_mutations FROM PUBLIC;
-- Server contract:
-- Verify identity and derive owner_id server-side.
-- Claim (owner_id, client_mutation_id) before writing. Reject same key with a different request hash.
-- In one transaction, lock the owner-scoped project, compare expected revision, insert snapshot + event + completed receipt.
-- Return the prior result for a matching completed retry; never blindly replay uncertain external effects.
-- Advance device cursors only after events are durably applied locally. Cursors use server sequence values, not device clocks.
-- Retain receipts for the supported offline retry window before pruning under an explicit retention policy.
