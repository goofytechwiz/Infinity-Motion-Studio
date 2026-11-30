# Authentication adapter contract

`auth/authenticate.mjs` is a provider-neutral boundary, not a complete login integration.

## Required adapter

- Supply `verifyAccessToken(token, { issuer, audience })` from a maintained identity-provider SDK or a carefully implemented JWT verifier.
- It MUST verify the cryptographic signature using trusted issuer keys and an explicit allowed algorithm, as well as issuer, audience, expiry, and provider-required token constraints. Decoding a JWT without verifying its signature is not acceptable.
- The boundary independently checks issuer, audience, expiry, optional not-before and issued-at claims, and a non-empty, bounded subject.
- Supply `resolveUser({ issuer, subject })` to map the verified immutable issuer/subject pair to an internal UUID in `app_users`.
- The returned request identity contains only the internal user ID and verified issuer/subject. User-editable profile metadata is never an authorization source.
- Token verification errors fail closed with 401; unavailable account lookup fails with 503; an identity without a provisioned internal account fails with 403.

## Internal account mapping

- `postgres-user-resolver.mjs` performs a parameterized lookup by the verified `(identity_issuer, identity_subject)` pair in `app_users`.
- Unknown identities return no account and fail authentication with 403. This helper never silently provisions or links accounts; a separately reviewed onboarding flow must create the internal account after successful provider verification.
- The helper expects a trusted server-side query function and is not connected to a database or HTTP route.

## Account provisioning

- `postgres-account-provisioner.mjs` creates an internal UUID account or returns the existing account for the same verified `(issuer, subject)` pair inside a trusted database transaction.
- The unique identity constraint makes repeated sign-in idempotent and prevents duplicate internal accounts. The helper never uses email as an account key.
- This helper does not verify the identity itself and is not an HTTP route. Call it only after the configured provider adapter has cryptographically verified the access token. The transaction callback must use a private server-side database connection.
- Account linking is a separate explicit flow requiring recent authentication of both identities and user confirmation; same-email identities must never be merged automatically.

## Required provider implementation safeguards

- Use the provider's maintained server SDK or a vetted JOSE/JWT library; never implement cryptographic verification by hand.
- Pin allowed signing algorithms; obtain signing keys only from the configured trusted issuer/JWKS endpoint; validate key issuer and key-use metadata.
- Cache JWKS safely and support key rotation without accepting arbitrary token-provided key URLs.
- Define a short access-token lifetime, refresh-token rotation/reuse detection, revocation/session termination, and account recovery policy.
- Provision internal users from verified issuer/subject pairs only. Do not use email as the stable identity key unless the provider's verified-email semantics are explicitly enforced as a separate account-linking flow.
- Enforce authorization on every project, revision, device, mutation receipt and asset operation; authentication alone does not grant access to another user's records.

## Not connected

No identity provider has been selected, no login UI or token refresh/session revocation is configured, and this authenticator is not mounted in the HTTP server. The current shared bearer token remains a development-only gate and must not be shipped to a public browser. Do not add a token or secret to GitHub Pages.

Before mounting this boundary, implement and test the provider-specific signature verifier, key rotation, token revocation/session policy, user provisioning, HTTPS, per-route authorization, and integration tests against the selected provider. The current unit tests use a mocked verifier; they do not prove JWT signatures or a production identity integration.
