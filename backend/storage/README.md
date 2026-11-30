# Durable generation storage design

The SQL files in this folder are PostgreSQL migration templates for the future authenticated generation service. They are **not applied**, are **not connected** to `server.mjs`, and do not create a database or enable generation.

## What it records

- Verified application-user identities mapped from an identity issuer and subject.
- Per-user daily spend policy.
- Live quotes with model/settings, price source, expiry and one-time consumption.
- Generation jobs with per-user idempotency keys and provider request IDs.
- A spend ledger for reservations, final charges, releases and adjustments.
- One terminal settlement record per job, preventing duplicate billing reconciliation.
- A private transactional outbox so accepted jobs cannot be committed without a durable worker handoff.

## Required transaction before any provider submission

1. Verify the user's access token and derive the internal user ID from trusted claims.
2. Load and lock the user's spend-policy row.
3. Check the daily cap against today's reservations and settled charges.
4. Validate quote ownership, expiry, model/settings and one-time use.
5. Create the job, spend reservation, and pending outbox event in the same transaction.
6. Commit, then let a private worker claim the outbox event. Never hold a database transaction open during a provider network request.
7. On ambiguous provider timeouts, mark the job `submission_unknown` and reconcile before retrying.
8. Poll status, store only safe result metadata/URLs, and reconcile actual billing into the ledger.

## Added transactional scaffolds

- `postgres-generation-store.mjs` reserves an unused, unexpired quote and creates an idempotent job, spend reservation and pending outbox event in one transaction. It compares the server-computed request fingerprint with the fingerprint persisted on the quote.
- `postgres-generation-settlement-store.mjs` locks a job, checks its original reservation, and writes a single terminal settlement. For either a completed or failed job it releases the full reservation and records any provider-reported actual charge, including partial charges on failures. A repeated identical settlement is harmless; conflicting billing data is rejected.
- `002_generation_settlements.sql` adds a unique settlement record per job.
- `003_generation_job_outbox.sql` adds a private outbox table with pending, processing, delivered, failed and manual-review states, retry count, lease timestamp/token and availability time.
- `postgres-outbox-store.mjs` claims batches with `FOR UPDATE SKIP LOCKED`, reclaims expired leases, and requires the current lease token for acknowledgement, retry, or manual-review handoff.
- `workers/generation-outbox-worker.mjs` retries only failures explicitly marked `retryable: true`. Permanent validation failures are failed. Any other error—including a timeout after a provider request may have been transmitted—is parked for manual reconciliation and marks the job `submission_unknown`. It does not call a provider.

These adapters are scaffolds, not connected to the API. Actual charges must come from trusted provider billing/usage data, never a browser-supplied value. A real database integration test and worker implementation are still required; current unit tests use mocked PostgreSQL-compatible clients.

## Not implemented yet

- No database instance, credentials, migration runner, repository adapter, user login, provider-specific token verifier, provider submission handler, deployed background worker, durable rate limiter, or live spend-cap enforcement is connected.
- The migrations have not been applied or integration-tested against a live PostgreSQL database.
- The schema requires adaptation to the selected identity provider and database host.
- No provider request is submitted by this milestone. Generation remains disabled and no credits are spent.

## Next engineering gate

Choose a no-cost or already available database/identity setup before writing a production adapter. Do not place database service-role keys, provider keys, or shared API tokens in GitHub Pages, browser storage, or client-side JavaScript. Once a database and identity provider are deliberately selected, implement real integration tests and a worker that claims outbox events with row locking/leases, then connect job submission behind explicit quote confirmation and operational spend controls.

## Cloud workspace schema (migration template)

- `004_cloud_workspace.sql` adds owner-scoped projects, immutable project revisions, private asset metadata and an ordered per-owner sync event feed.
- The project row is the concurrency lock; every write must compare the expected head revision and return a conflict rather than silently overwrite another device.
- Revision snapshots include a schema version and server-computed content hash. Asset rows contain private object keys, not public URLs.
- RLS is enabled and no browser policies are created. Apply only with a private backend role after adapting the identity mapping and testing against the chosen PostgreSQL host.
- This migration is not applied. No cloud workspace API, account login, object storage or sync worker is connected.
