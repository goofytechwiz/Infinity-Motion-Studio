# Infinity Motion Studio — secure generation API contract

This document defines the backend boundary for the static GitHub Pages frontend. The Node starter lives in backend/ and is intentionally fail-closed.

## Security requirements
- HTTPS only in deployment.
- Provider credentials stored as server-side environment secrets.
- Validate provider/model IDs server-side; never trust browser-supplied prices.
- Authentication, rate limits, request-size limits, and per-user spend limits before generation.
- Display a live quote and require explicit confirmation before any billable job.
- Never expose provider API keys or upstream authorization headers in responses/logs.

## Routes
- GET /health is public and returns service identity and generationEnabled: false.
- GET /v1/providers requires Bearer authentication.
- POST /v1/quote validates request shape and returns 503 until a provider adapter and live pricing source are configured.
- POST /v1/jobs returns 503 until quote-confirmed generation is implemented.

## Planned paid workflow
1. POST /v1/quote receives provider, model, media type, duration/resolution and output count. Server validates the model and returns amount, currency, pricing timestamp/source and uncertainty.
2. UI displays the quote and asks for explicit confirmation.
3. POST /v1/jobs accepts the quote ID and confirmation. Server revalidates price, spend limits and permissions before submission.
4. GET /v1/jobs/{jobId} returns normalized status and safe output URLs.

No backend is deployed, no provider credentials are configured, and no live generation is enabled.
