# PostgreSQL workspace store

The postgres-workspace-store.mjs module is a server-side repository adapter for the cloud workspace schema. It is deliberately not mounted in the public HTTP server until a verified identity provider, PostgreSQL connection, and deployment secrets are configured.

## Security contract

- Every read and write requires the internal ownerId produced by the verified authentication boundary. HTTP request bodies must never be allowed to choose this value.
- Project lookups and updates bind both project ID and owner ID. A project belonging to another account is indistinguishable from a missing project.
- Saves lock the owner-scoped project row, compare the expected head revision, and atomically insert an immutable snapshot, advance the head, and append a sync event.
- A stale revision returns HTTP 409; there is no last-write-wins overwrite.
- Documents are canonicalized for deterministic SHA-256 fingerprints, limited to 2 MB, restricted to plain JSON, and reject unsafe property names and non-finite numbers.
- SQL values are parameterized. The adapter expects a trusted PostgreSQL pool and must run only on the server.

## Operations

- listProjects({ ownerId, limit })
- getProject({ ownerId, projectId })
- saveProjectRevision({ ownerId, projectId, expectedHeadRevision, schemaVersion, document })

This is an adapter and testable security boundary, not a connected cloud service. The SQL migration still must be deliberately applied to a database, and the API must derive owner IDs from verified tokens before invoking it.

## Incremental sync and mutation receipts

`storage/postgres-sync-store.mjs` adds the sync protocol primitives:

- Device IDs are account-scoped. A device ID already owned by another account cannot be claimed.
- Event pulls use the server-generated monotonically increasing `studio_sync_events.sequence`, never client timestamps.
- Device acknowledgements are monotonic and cannot advance beyond the highest event sequence belonging to that account.
- Project mutations claim a unique `(owner_id, client_mutation_id)` receipt and, in one PostgreSQL transaction, lock the owner-scoped project, compare the expected head revision, insert the immutable snapshot, advance the head, append the event and complete the receipt.
- A matching completed retry returns the saved result without a second revision. Reusing a mutation ID with different content is rejected. An uncertain/non-completed receipt returns a conflict requiring reconciliation, not blind replay.

`routes/cloud-sync.mjs` defines authenticated HTTP endpoints for project list/detail, revision mutation, device registration, event pull and device acknowledgement. The owner ID is always taken from the injected verified authentication result. Both route and store layers require explicit rate limiting. The route factory is deliberately not mounted in `server.mjs`; production activation still requires the real identity verifier, PostgreSQL connection, reviewed migrations, durable rate limiting, and end-to-end tests across multiple devices. No cloud account or device has been connected by this code change.


## Recovery history and conflict resolution

- `listProjectRevisions({ ownerId, projectId, limit, beforeRevision })` returns owner-scoped immutable revision metadata, newest first, with a revision-number cursor. It does not expose document contents in the history listing.
- `getProjectRevision({ ownerId, projectId, revision })` retrieves one immutable snapshot only when it belongs to the authenticated owner and project.
- `restoreProjectRevision({ ownerId, projectId, sourceRevision, clientMutationId, expectedHeadRevision })` restores the selected snapshot by creating a brand-new revision through the idempotent mutation path. It never rewrites or deletes prior history. If the project head changed after the client loaded it, the expected-head check rejects the restore with a conflict.
- `GET /v1/projects/:projectId/revisions` lists history. `POST /v1/projects/:projectId/restore` performs an explicit restore-as-new-revision.
- `POST /v1/projects/:projectId/compare` accepts a base revision and the incoming local document. It compares changes made on the server and locally, reports overlapping JSON paths, and never writes or auto-merges. Arrays are treated as atomic values to avoid unsafe index-based merges. A client must present a user-directed resolution and submit the chosen complete document as a normal revision mutation.
- The comparison is advisory: the final save still uses the expected current head revision, so another concurrent edit cannot be silently overwritten.

These endpoints remain provider-neutral route/store scaffolding. They are not mounted, no migrations were applied, and no cloud account or local browser project was changed.
