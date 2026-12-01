-- Allow multiple assets to be added/removed at one project revision.
-- The event sequence is the unique ordering authority; revision is contextual.
ALTER TABLE studio_sync_events
  DROP CONSTRAINT IF EXISTS studio_sync_events_project_id_revision_event_type_key;
CREATE INDEX IF NOT EXISTS studio_sync_events_project_revision_idx
  ON studio_sync_events(project_id, revision, event_type);

-- Add an explicit, retryable deletion state. A failed object-store delete remains
-- non-downloadable and can safely retry the idempotent delete operation.
ALTER TABLE studio_assets
  DROP CONSTRAINT IF EXISTS studio_assets_status_check;
ALTER TABLE studio_assets
  ADD CONSTRAINT studio_assets_status_check
  CHECK (status IN ('pending', 'available', 'quarantined', 'deleting', 'deleted'));
