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
