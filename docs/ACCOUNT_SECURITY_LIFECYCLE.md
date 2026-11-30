# Infinity Motion Studio account lifecycle and session policy

This document defines the provider-neutral account lifecycle before any live identity service is selected.

## Sign-in and account creation

1. The browser redirects to the selected identity provider using Authorization Code + PKCE. The browser must not contain a client secret.
2. The provider authenticates the person and returns a short-lived access token through the supported SDK flow.
3. The backend verifies the token signature, explicit algorithm, issuer, audience, expiry, not-before and provider-specific claims using trusted provider keys.
4. The backend derives identity only from the verified immutable `iss` + `sub` pair.
5. A trusted backend transaction calls `postgres-account-provisioner.mjs`. It creates one internal UUID row in `app_users` or returns the existing row for the same issuer/subject pair. The unique database constraint prevents duplicate accounts on repeat or concurrent sign-in.
6. The application issues no home-grown password and stores no provider refresh token. Provider session lifecycle stays with the provider's maintained SDK and secure session mechanisms.

The provisioner is not an HTTP route and does not verify tokens itself. Never call it with browser-submitted identity data, decoded-but-unverified JWT claims, profile fields, or an email address.

## Account linking

- Email is not an account primary key.
- Never merge accounts because two providers return the same email address.
- Linking another identity requires an authenticated session on the existing account, fresh authentication of the second identity, clear user confirmation, and an atomic unique-constraint-protected insert.
- Unlinking must be blocked if it would leave the account with no usable sign-in method.
- Recovery or support staff must never be able to change an account's identity mapping based only on a display name, email claim, or screenshot.

## Session policy

- Prefer the provider's maintained SDK and its supported secure session storage. Do not put access or refresh tokens in localStorage, IndexedDB, project backups, exported media, URLs, analytics, or logs.
- Use short-lived access tokens and provider-managed refresh-token rotation/reuse detection where supported.
- Sign-out must revoke/end the provider session where supported and clear the local SDK session. A local-only sign-out must be clearly identified if provider revocation is unavailable.
- Provide a visible list of active sessions/devices and a revoke-other-sessions action only when the selected provider exposes reliable session management. Do not claim global revocation if only the current refresh token can be revoked.
- Require recent reauthentication for account linking, email/security changes, recovery changes, deletion, and sensitive exports.
- Enforce HTTPS, secure cookies where cookies are used, CSRF protection for cookie-authenticated mutations, strict CORS, rate limits and generic recovery responses.

## Recovery and account ownership

- Recovery must be delegated to the chosen provider's verified recovery flow. The app must not email a password, accept a user-chosen account UUID, or let support manually replace an identity subject without a separately audited recovery process.
- Do not disclose whether an email address is registered in recovery responses.
- Notify the account through an already verified channel after security-sensitive changes, where the provider supports it.
- Account deletion needs recent reauthentication, clear impact disclosure, a grace/undo policy where legally appropriate, and a backend transaction that removes or schedules removal of owned projects, revisions, assets and derived records according to a published retention policy.
- Export must be owner-scoped and must not include secrets, tokens, other users' records or provider credentials.

## Authorization

Authentication answers who signed in; it does not grant access to arbitrary resources. Every project, revision, sync event, device, mutation receipt, quote, job, ledger entry and asset operation must derive owner ID from the verified backend identity and scope its database query by that owner. Never accept `owner_id` from request JSON as authority.

## Current implementation boundary

- `authenticate.mjs`: verified-token claim boundary; provider signature verification remains an adapter responsibility.
- `postgres-user-resolver.mjs`: parameterized lookup for already-provisioned accounts.
- `postgres-account-provisioner.mjs`: atomic create-or-return for a verified identity, within a trusted database transaction.
- These helpers are unit-tested with mocks. No database, identity provider, login UI, refresh/session management, recovery route, account linking, deletion route, or owner-scoped cloud API is connected.
- The existing shared API bearer token is development-only and must never be embedded in the public GitHub Pages client.

## Before enabling real accounts

Choose and review an identity provider; implement its maintained SDK verifier and browser PKCE flow; configure database connectivity and least-privilege roles; wire the provisioner only after verified authentication; implement route-by-route ownership checks; test token rotation, replay, revocation, recovery, account linking, deletion, concurrent sign-in and cross-account isolation; then conduct a security review. Do not enable paid provider services or create external accounts without explicit approval.
