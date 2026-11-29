# Durable generation storage design

The SQL file in this folder is a PostgreSQL migration template for the future authenticated generation service. It is **not applied**, is **not connected** to `server.mjs`, and does not create a database or enable generation.

## What it records

- Verified application-user identities mapped from an identity issuer and subject.
- Per-user daily spend policy.
- Live quotes with model/settings, price source, expiry and one-time consumption.
- Generation jobs with per-user idempotency keys and provider request IDs.
- A spend ledger for reservations, final charges, releases and adjustments.

## Why this comes before connecting the queue adapter

The current API has a shared bearer token and in-memory quote storage. That is acceptable only as a closed development scaffold; it is not per-user authentication or durable production storage. A process restart loses quotes. A static frontend must never contain a shared backend secret. The provider queue adapter can submit billable requests, so it must remain disconnected until each user has a verified identity, a durable quote/job record, an atomic spend reservation, and a safe retry/reconciliation strategy.

## Required transaction before any provider submission

1. Verify the user's access token and derive the internal user ID from trusted claims.
2. Load and lock the user's spend-policy row.
3. Check the daily cap against today's reservations and settled charges.
4. Validate quote ownership, expiry, model/settings and one-time use.
5. Create the job using a unique `(user_id, idempotency_key)` and reserve spend in the same transaction.
6. Commit, then submit through a worker/outbox. Never hold a database transaction open during a provider network request.
7. On ambiguous provider timeouts, mark the job `submission_unknown` and reconcile before retrying.
8. Poll status, store only safe result metadata/URLs, and reconcile actual billing into the ledger.

## Not implemented yet

- No database instance, credentials, migration runner, repository adapter, user login, row-level security policy, background worker, durable rate limiter, or spend-cap enforcement is connected.
- The schema requires adaptation to the selected identity provider and database host.
- No provider request is submitted by this milestone. Generation remains disabled and no credits are spent.

## Next engineering gate

Choose a no-cost or already available database/identity setup before writing a production adapter. Do not place database service-role keys, provider keys, or shared API tokens in GitHub Pages, browser storage, or client-side JavaScript. Once a database and identity provider are deliberately selected, implement and test the transactional repository and auth middleware, then connect job submission behind the explicit quote-confirmation gate.
## Transactional adapter added

`postgres-generation-store.mjs` now provides an injectable PostgreSQL pool adapter for the critical quote-to-job reservation transaction. It locks the user's spend-policy row, checks for an existing idempotent job, locks and validates the user's unexpired unused quote, calculates daily ledger usage with exact six-decimal integer arithmetic, consumes the quote, creates the job, and records the reservation in one transaction. A matching retry returns the existing job; reusing the same idempotency key with a different request fingerprint is rejected.

The adapter is deliberately not mounted in the HTTP server. It has no database connection string or credentials, and the schema has not been applied. Tests use a mocked PostgreSQL-compatible client; they are not a substitute for integration tests against the selected database engine.

## Authentication boundary added

`../auth/authenticate.mjs` accepts only a bearer token verified by an injected cryptographic verifier, checks issuer/audience/expiry/subject, and maps the verified issuer/subject pair to an internal user UUID. It ignores user-editable metadata. No identity provider has been selected and this boundary is not mounted. See `../auth/README.md` for the mandatory signature-verification contract.

Before any live job submission, also implement the provider-specific verifier, real database integration tests, job worker/outbox, settlement/release logic, safe output handling, and an operational review of concurrency and spend limits.

The SQL template now enables row-level security on all five tables and creates no browser-facing policies; ordinary database roles therefore see no rows by default. It also revokes table privileges from `PUBLIC`. A real deployment must use a private server-only database role and verify its grants/RLS behavior against the selected database. This template has not been applied or integration-tested against a live PostgreSQL instance.


## Quote-to-request binding

Each persisted quote must store a SHA-256 `request_fingerprint` for the complete canonical generation payload (provider, model, media type, normalized settings and prompt). The transactional reservation adapter compares that value with the incoming request fingerprint before consuming the quote. This prevents a valid quote from being reused for a changed prompt or settings. The future quote-creation path must calculate and persist the fingerprint from the exact normalized payload; do not accept a client-supplied fingerprint as authoritative.


The backend also includes `../providers/request-fingerprint.mjs`, which computes a deterministic SHA-256 digest over the complete normalized JSON payload. The future quote-issuance path must use this helper server-side and persist the digest as `request_fingerprint`; the reservation adapter then compares it before consuming the quote. The helper is tested but not yet connected to the current in-memory quote route.
