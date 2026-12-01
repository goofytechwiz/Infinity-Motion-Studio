-- Allow multiple assets to be added/removed at the same project revision.
-- The event sequence is the unique ordering authority; revision is contextual.
ALTER TABLE studio_sync_events
  DROP CONSTRAINT IF EXISTS studio_sync_events_project_id_revision_event_type_key;
CREATE INDEX IF NOT EXISTS studio_sync_events_project_revision_idx
  ON studio_sync_events(project_id, revision, event_type);
