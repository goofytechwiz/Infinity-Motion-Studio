# Authentication adapter contract

`auth/authenticate.mjs` is a provider-neutral boundary, not a complete login integration.

## Required adapter

- Supply `verifyAccessToken(token, { issuer, audience })` from a maintained identity-provider SDK or a carefully implemented JWT verifier.
- It MUST verify the cryptographic signature using trusted issuer keys, the allowed algorithm, issuer, audience, expiry, and applicable token constraints. Decoding a JWT without verifying its signature is not acceptable.
- Supply `resolveUser({ issuer, subject })` to map the verified immutable issuer/subject pair to an internal UUID in `app_users`.
- The returned request identity contains only the internal user ID and verified issuer/subject. User-editable profile metadata is never an authorization source.

## Not connected

No identity provider has been selected, no login UI or token refresh/session revocation is configured, and this authenticator is not mounted in the HTTP server. The current shared bearer token remains a development-only gate and must not be shipped to a public browser. Do not add a token or secret to GitHub Pages.

Before mounting this boundary, implement and test the provider-specific signature verifier, key rotation, token revocation/session policy, user provisioning, HTTPS, and per-route authorization.