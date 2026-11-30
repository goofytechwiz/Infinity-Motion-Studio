# Cloud Workspace API and sync contract

Status: design and schema scaffold only. No database, identity provider, object storage, API routes, or cloud sync is connected. Implement after an identity/database host is deliberately selected.

## Product behavior
- Existing localStorage projects remain the working copy until an authenticated cloud copy is explicitly created.
- First sign-in offers import/backup of local projects; never silently replace local data with a cloud snapshot.
- Show local save, cloud save, offline, syncing, conflict and error states separately.
- Do not sync temporary browser object URLs. Upload media as private assets and store asset IDs in project documents.
- Never put access/refresh tokens, database credentials, signed URLs or provider secrets in project JSON or logs.

## Identity boundary
Use a maintained identity provider SDK and verified access-token validation. Map verified immutable issuer/subject claims to app_users.id. Never accept owner_id, roles, permissions or account identity from client JSON. Never ship a shared backend bearer token in the public web app.

## Proposed endpoints
All /v1/workspace routes require a verified user session and server-derived owner ID. Responses use Cache-Control: no-store.

### POST /v1/workspace/projects
Create a project and first immutable revision. Request includes a client-generated project UUID, title, type, schema version and initial document. Create project, revision 1 and sync event in one transaction. Repeated clientMutationId returns the original result.

### GET /v1/workspace/projects?cursor=<opaque>
Return only the authenticated user's non-archived project metadata changed after the opaque cursor, plus the next cursor. Ownership is derived from verified identity. Pagination is bounded.

### GET /v1/workspace/projects/:id
Return current project document and revision metadata only if the authenticated user owns it. Unknown and non-owned IDs must not reveal existence.

### PUT /v1/workspace/projects/:id
Request includes expectedHeadRevision, clientMutationId, schemaVersion and the full validated document. Lock the owner-scoped project row and compare expected revision. On match, insert immutable snapshot, advance head revision and append sync event atomically. On mismatch return 409 REVISION_CONFLICT with safe revision metadata; do not use last-write-wins.

### POST /v1/workspace/projects/:id/assets/upload-intent
Validate ownership, file type, declared size and quota. Return a short-lived, single-purpose signed upload URL and asset ID. Uploads go to a private bucket, never the public static host.

### POST /v1/workspace/assets/:id/complete
Verify object existence, actual size and checksum; scan/quarantine as required; only then mark available. Downloads use fresh short-lived signed URLs after ownership checks.

### POST /v1/workspace/projects/:id/archive
Archive with expected revision and idempotency key. Keep a retention window and explicit restore/deletion workflow.

## Conflict and offline rules
1. Each local edit advances a local mutation sequence; the server owns canonical revision numbers.
2. Every save uses one explicit expectedHeadRevision.
3. A stale write returns 409 and preserves both local draft and server revision.
4. UI offers compare/reload/duplicate-as-copy resolution. Never silently choose the last writer.
5. Offline mutations remain queued locally and replay in order with idempotency keys after reconnect.
6. If acknowledgement is lost, retrying the same mutation key returns the original result.
7. Sync cursors are opaque and server-issued; device clocks do not determine ordering.

## Limits and safety gates
- Per-user project count, document size, asset count and storage quotas.
- MIME sniffing and extension allowlists; never trust browser Content-Type alone.
- Upload limits, checksum verification, malware scanning/quarantine and private object storage.
- Short-lived signed URLs scoped to one object and operation.
- Authorization checks on every project, revision and asset operation.
- Durable rate limits, audit logs, account deletion/export and retention policies.
- Backup/restore drills, migration rollback and real PostgreSQL integration tests.
- No public launch until security review, concurrency tests and two-device offline/reconnect tests pass.

## Additional sync safeguards
- Migration 005 adds per-device server cursors and idempotent mutation receipts. A retry with the same mutation ID and payload returns the prior result; a reused ID with a different payload is rejected.
- The detailed rollout and privacy contract is documented in docs/CLOUD_SYNC_ARCHITECTURE.md.

## Current limitations
The SQL migration is a template and has not been applied. The Node API does not mount these routes. There is no account UI or live sign-in. The public site continues to store projects locally in the browser. No cloud data is created by this scaffold.
