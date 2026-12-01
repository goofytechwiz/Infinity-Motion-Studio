# Infinity Motion Studio API starter

This is a deliberately fail-closed Node.js backend starter. It is not deployed. It can request read-only fal pricing when a server-side FAL_KEY is configured; it cannot submit generation jobs.

## Local run
- Install Node.js 20 or newer.
- Copy .env.example to .env and set INFINITY_API_TOKEN to a long random secret.
- Set ALLOWED_ORIGIN to the exact frontend origin.
- Export those variables in your shell or use a local environment loader, then run npm start.

## Local checks
Run `npm test` from the `backend/` directory to exercise catalog validation and HTTP integration safety tests. These tests do not call a provider or incur charges.

## Routes
- GET /health is public and reports generationEnabled: false.
- GET /catalog is public, rate-limited and returns read-only model metadata. It exposes no credentials, account status or live prices.
- GET /v1/providers requires Bearer authentication and returns the server-side provider/model catalog, supported media types, and model-specific setting metadata. A present FAL_KEY is reported only as credentials-present; it does not enable generation.
- POST /v1/quote requires authentication. For supported fal models, it can request read-only live pricing when FAL_KEY is configured server-side; quotes are currently held in memory and expire after five minutes. Other providers return 503.
- POST /v1/jobs requires authentication and returns 503 until a quote-confirmed provider workflow is implemented.

## Safety behavior
- Provider calls are disabled by default.
- Missing API token fails closed for protected routes.
- Exact-origin CORS allowlist, JSON content-type enforcement, small JSON body limit, basic in-memory rate limiting with stale-entry cleanup, no-store responses, and defensive response headers.
- No provider credentials are present in this repository.
- Never expose the backend token in frontend code, localStorage, screenshots, or GitHub.
- Do not enable generation until user authentication, durable rate limits, spend caps, provider-specific validation, durable quote storage, live quote/confirm, job polling, and secure output handling are implemented.

The in-memory rate limiter is only a starter guard; use a durable shared limiter before production deployment. This starter is not a production security audit.

## Pricing and model adapters
The fal pricing adapter performs read-only price lookups. The separate fal queue adapter can build and submit provider-native requests and poll results, but it is intentionally not connected to the HTTP job route. No inference request is submitted by this backend build.

## Durable storage and authentication scaffolds
- `storage/001_generation_records.sql` defines user, quote, job and spend-ledger tables.
- `storage/002_generation_settlements.sql` adds one-time terminal settlement records.
- `storage/003_generation_job_outbox.sql` adds a durable worker handoff table. The quote reservation transaction inserts the pending outbox event atomically with the job and spend reservation.
- `storage/postgres-outbox-store.mjs` claims rows with `FOR UPDATE SKIP LOCKED`, reclaims expired leases, fences acknowledgements with lease tokens, and can park ambiguous submissions for manual review.
- `workers/generation-outbox-worker.mjs` retries only errors explicitly declared safe to retry. Unclassified failures are parked as `submission_unknown`; they are not automatically resubmitted.
- `auth/authenticate.mjs` defines a provider-neutral verified-token boundary. It independently checks issuer, audience, expiry, optional not-before/issued-at claims and bounded subject; the provider adapter must still verify JWT signatures with trusted keys. It is not mounted in the server.
- `auth/README.md` documents the identity-provider adapter contract, key rotation, session policy, immutable issuer/subject mapping and per-resource authorization requirements.
- `auth/postgres-user-resolver.mjs` performs a parameterized lookup for an already-provisioned account using the verified issuer/subject pair; it never creates or links accounts implicitly. Its tests verify query parameterization and fail-closed behavior.
- `auth/postgres-account-provisioner.mjs` atomically creates or returns an internal account for a verified issuer/subject pair within a trusted database transaction; repeated sign-in does not create duplicate accounts.
- `test/postgres-account-provisioner.test.mjs` covers first sign-in, repeat sign-in, transaction use and malformed identity rejection.
- `docs/ACCOUNT_SECURITY_LIFECYCLE.md` defines provider-managed sessions, secure recovery, explicit identity linking, account deletion, owner-scoped authorization and the prerequisites before enabling real accounts.
- `test/authenticate.test.mjs` covers malformed/oversized tokens, claim validation, editable-metadata isolation, unprovisioned users, lookup outages and fail-closed behavior. Its verifier is mocked; it does not prove a live provider integration.
- `storage/postgres-generation-store.mjs` reserves a quote and creates a job, spend reservation and outbox event transactionally.
- `storage/postgres-generation-settlement-store.mjs` reconciles a completed or failed job exactly once by releasing the original reservation and recording actual charge (if any).
- `providers/request-fingerprint.mjs` computes a canonical SHA-256 digest. The future quote-issuance path must calculate and persist it server-side; the browser must never be trusted to supply it.
- Unit tests use mocks. No live database, identity provider, API hosting, or worker has been configured or tested. None of these adapters is mounted in the HTTP server.

Generation remains disabled. Do not connect the fal queue adapter until provider-specific authentication, live database integration tests, durable worker processing, safe result handling, spend settlement, and operational controls are complete.

## Cloud workspace foundation
- `cloud/README.md` defines the proposed authenticated project/sync API, offline queue, revision-conflict behavior and private asset upload contract.
- `storage/004_cloud_workspace.sql` defines owner-scoped projects, immutable JSON revisions, private asset metadata and an ordered sync event feed.
- `storage/005_cloud_sync_safety.sql` adds per-device acknowledged cursors and idempotent mutation receipts to prevent duplicate writes after interrupted network requests.
- `docs/CLOUD_SYNC_ARCHITECTURE.md` defines opt-in privacy boundaries, conflict handling, rollout gates and the two-device test plan.
- `storage/postgres-workspace-store.mjs` implements owner-scoped project listing/reading and optimistic, immutable revision saves. It derives ownership only from a trusted internal owner ID, locks the project row, rejects stale revisions, and commits the snapshot, head update and sync event together.
- `test/postgres-workspace-store.test.mjs` verifies owner-scoped queries, atomic revision writes, cross-account/missing/archived/stale rejection and document limits.
- `cloud/WORKSPACE_STORE.md` documents the adapter contract and explicitly records that it is not mounted or connected to a live database.
- `routes/private-assets.mjs` provides a provider-neutral HTTP route factory for upload initiation, upload completion, short-lived download URLs and deletion. It authenticates each request, derives owner identity only from the verified authentication result, rejects client-supplied owner fields/unknown JSON fields, limits request bodies, and requires an injected per-account rate limiter. It is intentionally not mounted in `server.mjs` until a real verifier, database and private storage adapter are configured.
- `test/private-assets-routes.test.mjs` verifies unauthenticated denial, owner-ID spoofing rejection, owner-scoped operation arguments, input validation, unsupported methods and rate limiting.
- `storage/private-asset-store.mjs` implements a provider-neutral private asset lifecycle: owner-scoped upload initiation, short-lived signed URLs, server-side object size/MIME/checksum verification, mandatory malware scanning before promotion, owner-scoped downloads and safe deletion. It is not connected to a storage vendor or HTTP route.
- `test/private-asset-store.test.mjs` covers project ownership, MIME/size validation, upload verification, malware-scan promotion, quarantine on malicious verdict or scanner outage, private download authorization and deletion ordering.
- `storage/006_asset_event_multiplicity.sql` allows multiple asset events at one project revision; apply after migrations 004 and 005 in a reviewed database migration.
- `cloud/PRIVATE_MEDIA_STORAGE.md` describes the private bucket contract, security controls and remaining malware-scanning/deployment requirements.
- This is schema/design scaffolding only. It has not been applied to PostgreSQL, is not mounted in the HTTP API, and does not create user accounts or cloud sync. The existing local browser workspace remains unchanged.
- A production identity provider, verified token adapter, database host/connection, private object storage, migration runner, API handlers and real integration tests are still required. Do not expose database or identity-provider service keys to the browser.

- `storage/postgres-sync-store.mjs` implements owner-scoped device registration, server-sequence event pulls, monotonic device acknowledgements, and transactional idempotent project mutations. A matching retry returns its stored result; reusing a mutation ID for different content or an uncertain receipt is rejected for reconciliation.
- `routes/cloud-sync.mjs` exposes a provider-neutral authenticated route factory for project reads, project revision writes, device registration/acknowledgement and incremental event pulls. It derives owner identity only from the verified auth adapter and rejects extra fields. It is not mounted in the public server.
- `test/postgres-sync-store.test.mjs` and `test/cloud-sync-routes.test.mjs` cover transaction boundaries, idempotent retries, cursor/ack behavior, owner scoping, unauthenticated denial and malformed input.
- The sync store and route factory also provide owner-scoped immutable revision history, restore-as-a-new-revision, and a read-only three-way conflict comparison that reports overlapping paths without auto-merging. These remain unmounted scaffolding and require explicit user-directed resolution before saving.
