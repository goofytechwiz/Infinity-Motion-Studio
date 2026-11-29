# Infinity Motion Studio API starter

This is a deliberately fail-closed Node.js backend starter. It is not deployed and does not connect to an AI provider.

## Local run
- Install Node.js 20 or newer.
- Copy .env.example to .env and set INFINITY_API_TOKEN to a long random secret.
- Set ALLOWED_ORIGIN to the exact frontend origin.
- Export those variables in your shell or use a local environment loader, then run npm start.

## Routes
- GET /health is public and reports generationEnabled: false.
- GET /v1/providers requires Bearer authentication and reports no configured adapters.
- POST /v1/quote requires authentication and returns 503 until provider adapters and a live pricing source are implemented.
- POST /v1/jobs requires authentication and returns 503 until a quote-confirmed provider workflow is implemented.

## Safety behavior
- Provider calls are disabled by default.
- Missing API token fails closed for protected routes.
- Exact-origin CORS allowlist, small JSON body limit, basic in-memory rate limiting, no-store responses.
- No provider credentials are present in this repository.
- Never expose the backend token in frontend code, localStorage, screenshots, or GitHub.
- Do not enable generation until user authentication, durable rate limits, spend caps, provider-specific validation, live quote/confirm, job polling, and secure output handling are implemented.

The in-memory rate limiter is only a starter guard; use a durable shared limiter before production deployment. This starter is not a production security audit.
