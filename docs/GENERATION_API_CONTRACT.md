# Infinity Motion Studio — secure generation API contract

This document defines the backend boundary for the static GitHub Pages frontend. It is a contract, not a deployed server.

## Required security
- Serve the API over HTTPS.
- Keep provider credentials in server-side environment secrets only.
- Validate allowed provider/model IDs on the server; never trust a browser-supplied price.
- Enforce authentication, rate limits, request size limits, and per-user spend limits before enabling generation.
- Return a cost quote and require explicit confirmation before submitting a billable job.
- Never expose provider API keys, raw secret values, or upstream authorization headers in responses or logs.

## Health
GET /health returns JSON with ok: true, service: "infinity-motion-api", version, providers, and generationEnabled.

## Planned generation flow
1. POST /v1/quote receives a provider, model, media type, duration/resolution and requested outputs. The server validates the model and returns a quote with currency, estimated amount, pricing timestamp/source, and any uncertainty.
2. The UI displays the quote and asks the user to confirm.
3. POST /v1/jobs accepts the same request plus an explicit confirmation token/quote ID. The server revalidates price, limits and permissions before creating a provider job.
4. GET /v1/jobs/{jobId} returns normalized status and safe output URLs.

The frontend must not submit a generation job until a valid quote has been displayed and the user has confirmed it. Provider-specific request/response adapters are added only after provider accounts and credentials are available.

## Current status
No endpoint is deployed, no provider credentials are configured, and no live generation is enabled.
