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


## Pricing adapter\nThe fal adapter calls the read-only Platform API at `https://api.fal.ai/v1/models/pricing` with the exact endpoint ID and the server-side `FAL_KEY`. It supports per-image and per-second billing. For MiniMax H3 Max Turbo, the quote includes a 0.7-second duration buffer because the model documentation says output may run about 0.7 seconds longer than requested. Megapixel-priced models fail closed until exact output dimensions can be established from the selected model settings. Unsupported units fail closed. Quotes expire after five minutes and are held in memory in this starter; this is not durable storage and must be replaced before production. The pricing API call does not submit an inference request.\n\n## Model catalog
The initial catalog describes FLUX.1 Schnell for image work and MiniMax H3 Max Turbo for video work through fal.ai, plus planned provider entries for Kling, Runway, Luma, Pika, Ideogram, and Recraft. The fal pricing adapter performs read-only pricing lookups. A separate fal queue adapter now maps validated studio inputs to provider-native request payloads and can poll the same job for status/results, but it is not connected to the HTTP job route. No inference request is submitted by this backend build. Do not treat a configured credential as proof that an account is funded or a model is available.


## Durable storage design
The `storage/001_generation_records.sql` file is a PostgreSQL schema template for per-user identity mapping, quotes, jobs, idempotency and a spend ledger. It is not applied and is not connected to the API. See `storage/README.md` for the transaction and security gates. Generation remains disabled until a real identity provider, durable database, spend controls and production worker are implemented.

## Authentication and transactional storage scaffolds
- `auth/authenticate.mjs` defines a provider-neutral verified-token boundary. It is not a JWT signature verifier by itself and is not mounted in the server. A selected identity provider's maintained SDK/verifier must verify signature, issuer, audience, expiry and token policy before this boundary is used.
- `storage/postgres-generation-store.mjs` defines the transactional PostgreSQL quote-consumption/job/spend-reservation operation. It is injected with a pool and is not connected to the HTTP routes.
- Unit tests use mocks. No live database or identity provider has been configured or tested. The SQL migration remains a template and has not been applied.
- The current HTTP server still uses its development shared bearer token. Never place that token in the static frontend. Do not enable the fal queue adapter until provider-specific auth, live database integration, durable job processing and spend settlement are complete.

## Canonical request fingerprint helper

`providers/request-fingerprint.mjs` creates a SHA-256 fingerprint from a complete JSON-compatible generation payload using recursively sorted object keys. It preserves array order, rejects non-JSON values and non-finite numbers, and is intended to run after model/settings validation. The quote-creation path must calculate the digest server-side and persist it with the quote; never trust a digest supplied by the browser. This helper is tested but is not yet wired into quote issuance or a live database.
