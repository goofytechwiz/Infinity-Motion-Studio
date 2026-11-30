# Cross-device workspace and sync design

Status: implementation-ready architecture notes; no cloud account, database, object storage, or network sync is active.

## User-facing promise
The browser remains the immediate local workspace. Cross-device sync is opt-in, private by default, and only starts after a user chooses an identity/storage provider, reviews the data scope, and explicitly enables it. GitHub Pages is static hosting and is not a private user-data database.

## Data flow
1. Local project documents and local media remain on the device.
2. User signs in through a selected identity provider. The backend validates the signed identity; the browser never sends a trusted owner ID or shared API secret.
3. The user chooses which projects to add to cloud storage. The first sync is an explicit import, not a silent overwrite.
4. Project JSON is versioned and saved as immutable revisions with server-owned revision numbers.
5. Media is uploaded separately to private object storage using short-lived, single-purpose signed upload URLs. Project documents store stable asset IDs, not object URLs or temporary browser blob URLs.
6. A server event cursor and local pending-mutation queue allow offline work to resume after reconnect.
7. A stale revision produces a conflict. Both copies are preserved and the user chooses compare, keep local as a copy, or load remote.

## Conflict policy
No last-write-wins. Every write supplies the revision it was based on and an idempotency key. A revision mismatch returns a conflict and leaves both versions intact. Retried requests with the same key and payload return the original result; the same key with a different payload is rejected. Device cursors advance only after changes are durably applied locally.

## Privacy and security boundaries
- No public buckets and no anonymous project reads.
- Owner identity and authorization come from verified server-side claims.
- Never place provider keys, database service keys, refresh tokens or signed URLs in source control, project JSON, or browser localStorage.
- Check ownership on every project, revision, asset, archive and download request.
- Validate file type from content, enforce quotas, verify checksums, quarantine untrusted uploads, and issue short-lived URLs.
- Provide account export, deletion, retention controls, audit events and backup/restore drills before public launch.
- No collaboration or sharing until role-based authorization and revocation are implemented.

## Proposed rollout
1. Keep portable IMS complete backups as the user-controlled transfer path.
2. Select a hosted identity + database + private object storage provider only after reviewing free-tier limits, data region, privacy terms, exportability and likely costs.
3. Implement verified sign-in and server-side project APIs; run migrations in a test database.
4. Add explicit per-project cloud opt-in and separate local/cloud status indicators.
5. Add private asset upload/download with quota and deletion handling.
6. Add offline queue, idempotent writes, conflict UI and device cursors.
7. Test two devices, offline edits, lost acknowledgements, simultaneous edits, account deletion, backup restoration and unauthorized access before enabling general use.

## Current status
- Existing schema 004 defines owner-scoped projects, immutable revisions, private asset metadata and a sync event feed.
- Migration 005 adds per-device cursors and idempotent mutation receipts.
- These SQL files are templates only. They have not been applied to a database.
- The Node API does not mount workspace routes. There is no live identity provider, database, private object storage, cloud account UI or sync job.
- The public site remains local-first. The complete IMS backup export/import is the current cross-device transfer method.
