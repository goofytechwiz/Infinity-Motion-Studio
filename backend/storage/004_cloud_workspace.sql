-- Infinity Motion Studio cloud workspace schema.
-- Template only: NOT applied to a database and NOT connected to the HTTP API.
-- Requires 001_generation_records.sql (app_users) first.
-- All tables are backend-owned. No browser-facing RLS policies are defined.

CREATE TABLE IF NOT EXISTS studio_projects (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  project_type text NOT NULL DEFAULT 'film' CHECK (project_type IN ('film', 'animation', 'series', 'game_cinematic', 'music_video', 'other')),
  schema_version integer NOT NULL CHECK (schema_version > 0),
  head_revision bigint NOT NULL DEFAULT 0 CHECK (head_revision >= 0),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, owner_id)
);
CREATE INDEX IF NOT EXISTS studio_projects_owner_updated_idx ON studio_projects(owner_id, updated_at DESC, id);

-- Immutable snapshots provide recovery and deterministic conflict handling.
CREATE TABLE IF NOT EXISTS studio_project_revisions (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  parent_revision bigint NOT NULL CHECK (parent_revision >= 0),
  schema_version integer NOT NULL CHECK (schema_version > 0),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  content_sha256 char(64) NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id, owner_id) REFERENCES studio_projects(id, owner_id) ON DELETE CASCADE,
  UNIQUE (project_id, revision),
  UNIQUE (id, project_id, owner_id),
  CHECK (revision = parent_revision + 1)
);
CREATE INDEX IF NOT EXISTS studio_project_revisions_owner_created_idx ON studio_project_revisions(owner_id, created_at DESC);

-- Private asset metadata. Object keys are never public URLs.
CREATE TABLE IF NOT EXISTS studio_assets (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  object_key text NOT NULL UNIQUE,
  original_name text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 255),
  media_type text NOT NULL CHECK (media_type IN ('image', 'video', 'audio', 'document', 'other')),
  content_type text NOT NULL CHECK (length(content_type) BETWEEN 1 AND 160),
  byte_size bigint NOT NULL CHECK (byte_size > 0),
  sha256 char(64) CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available', 'quarantined', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id, owner_id) REFERENCES studio_projects(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS studio_assets_project_created_idx ON studio_assets(project_id, created_at DESC);

-- Ordered change feed for incremental sync. Device timestamps are not ordering authority.
CREATE TABLE IF NOT EXISTS studio_sync_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  event_type text NOT NULL CHECK (event_type IN ('project_created', 'project_updated', 'project_archived', 'asset_added', 'asset_removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id, owner_id) REFERENCES studio_projects(id, owner_id) ON DELETE CASCADE,
  UNIQUE (project_id, revision, event_type)
);
CREATE INDEX IF NOT EXISTS studio_sync_events_owner_sequence_idx ON studio_sync_events(owner_id, sequence);

ALTER TABLE studio_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_project_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_sync_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE studio_projects, studio_project_revisions, studio_assets, studio_sync_events FROM PUBLIC;
REVOKE ALL ON SEQUENCE studio_sync_events_sequence_seq FROM PUBLIC;

-- Required server transaction for each save:
-- 1. Verify identity and derive owner_id from verified claims, never request JSON.
-- 2. Lock the project row scoped by both project ID and owner ID.
-- 3. Compare expected_head_revision; on mismatch return 409 and never overwrite.
-- 4. Validate/migrate the document, enforce limits, compute canonical SHA-256 server-side,
--    then insert revision + sync event and advance head_revision in one transaction.
-- 5. A retry with the same client mutation ID must return the original result.
-- 6. Asset uploads use pending records, short-lived signed URLs, checksum verification
--    and quarantine/scanning before the asset becomes available.
