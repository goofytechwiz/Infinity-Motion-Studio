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
- GET /catalog is public, rate-limited and returns read-only provider/model metadata for the frontend. It must never expose secrets, account status or live prices.
- GET /v1/providers requires Bearer authentication and returns server-owned provider/model metadata, including supported media types and model-specific settings. Catalog visibility does not mean a provider is connected or generation is enabled.
- POST /v1/quote requires providerId, modelId, mediaType, and optional model-specific settings. It validates provider/model ownership, media type, supported setting names, enumerated values, and numeric bounds against the server catalog. Invalid requests return 400. Valid requests still return 503 until a live pricing adapter is configured; no quote ID or amount is fabricated.
- POST /v1/jobs returns 503 until quote-confirmed generation is implemented.

## Planned paid workflow
1. The frontend may show a clearly labeled reference estimate using a recently checked public rate and explicit size/duration assumptions. This is not a quote and must never be treated as authoritative. POST /v1/quote receives provider, model, media type, duration/resolution and output count. Server validates the model and returns amount, currency, pricing timestamp/source and uncertainty. The current starter validates requests, then returns 503 because no live pricing adapter is configured. It never fabricates a quote ID or amount.
2. UI displays the quote and asks for explicit confirmation.
3. POST /v1/jobs accepts the quote ID and confirmation. Server revalidates price, spend limits and permissions before submission.
4. GET /v1/jobs/{jobId} returns normalized status and safe output URLs.

No backend is deployed, no provider credentials are configured, and no live generation is enabled.


## Initial catalog scope
- Image metadata: `fal-ai/flux/schnell` (FLUX.1 Schnell).
- Video metadata: `minimax/h3-max-turbo/text-to-video` (MiniMax H3 Max Turbo).
- Additional provider placeholders: Kling AI, Runway, Luma, Pika, Ideogram, and Recraft. No model IDs or capabilities are asserted for those placeholders yet.
- The catalog is descriptive only. No upstream calls, quotes, jobs, or charges can occur through this milestone.


## Frontend reference estimate (planning only)
- FLUX.1 Schnell: $0.003 USD per megapixel. The current Image Studio preview estimates common preset dimensions (not a guaranteed model output dimension) multiplied by output count.
- MiniMax H3 Max Turbo text-to-video: $0.01875 USD per requested second.
- The UI labels these as reference estimates with a last-checked date. They are not live quotes, do not guarantee final billing, and are never trusted by the backend.
- The confirmation control remains disabled. The current POST /v1/quote route returns 503; no job can be submitted and no provider can be charged through this build.


## Quote validation milestone
- The server validates incoming quote requests against the server-owned catalog and applies model defaults.
- Unknown providers/models, media-type mismatches, unsupported settings, invalid option values, and out-of-range numeric values are rejected with HTTP 400.
- A valid request currently receives HTTP 503 with `quoteIssued: false` and `requestValidated: true`. No quote amount, quote ID, provider request, or charge is created.
- Automated tests cover valid image/video requests, defaults, malformed bodies, unsupported settings, and invalid ranges.
