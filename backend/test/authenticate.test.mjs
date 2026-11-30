import test from "node:test";
import assert from "node:assert/strict";
import { createAuthenticator } from "../auth/authenticate.mjs";

const issuer = "https://identity.example";
const audience = "infinity-motion-api";
const userId = "11111111-1111-4111-8111-111111111111";
const baseClaims = { iss: issuer, aud: audience, sub: "subject-123", exp: 2000000000, user_metadata: { role: "admin" } };
const request = { headers: { authorization: "Bearer signed.token.value" } };

test("maps a cryptographically verified issuer/subject to an internal user", async () => {
  let resolved;
  const authenticate = createAuthenticator({
    issuer, audience, now: () => 1000,
    verifyAccessToken: async token => { assert.equal(token, "signed.token.value"); return baseClaims; },
    resolveUser: async identity => { resolved = identity; return { id: userId }; }
  });
  const result = await authenticate(request);
  assert.deepEqual(resolved, { issuer, subject: "subject-123" });
  assert.deepEqual(result, { id: userId, issuer, subject: "subject-123" });
  assert.equal("role" in result, false);
  assert.equal(Object.isFrozen(result), true);
});

test("requires a verifier, issuer, audience, resolver, and clock", () => {
  assert.throws(() => createAuthenticator({ issuer, audience, resolveUser: async () => ({ id: userId }) }), TypeError);
  assert.throws(() => createAuthenticator({ issuer, resolveUser: async () => ({ id: userId }), verifyAccessToken: async () => baseClaims }), TypeError);
  assert.throws(() => createAuthenticator({ issuer, audience, verifyAccessToken: async () => baseClaims, resolveUser: async () => ({ id: userId }), now: 1 }), TypeError);
});

test("rejects missing, malformed, oversized, or invalid bearer tokens", async () => {
  const authenticate = createAuthenticator({
    issuer, audience, verifyAccessToken: async () => { throw new Error("bad signature"); },
    resolveUser: async () => ({ id: userId })
  });
  for (const authorization of [undefined, ["Bearer signed.token"], "Basic abc", "Bearer ", "Bearer " + "a".repeat(8193), "Bearer bad.token"]) {
    await assert.rejects(() => authenticate({ headers: { authorization } }), error => error.status === 401);
  }
});

test("checks issuer, audience, expiry, not-before, issued-at, and subject", async () => {
  const cases = [
    { ...baseClaims, iss: "https://attacker.example" },
    { ...baseClaims, aud: "other-service" },
    { ...baseClaims, exp: 1 },
    { ...baseClaims, sub: "" },
    { ...baseClaims, sub: " subject-123" },
    { ...baseClaims, exp: undefined },
    { ...baseClaims, nbf: 2 },
    { ...baseClaims, nbf: "soon" },
    { ...baseClaims, iat: 62 },
    { ...baseClaims, iat: "now" }
  ];
  for (const claims of cases) {
    const authenticate = createAuthenticator({
      issuer, audience, now: () => 1000,
      verifyAccessToken: async () => claims,
      resolveUser: async () => ({ id: userId })
    });
    await assert.rejects(() => authenticate(request), error => error.status === 401);
  }
});

test("ignores user-editable metadata and rejects unprovisioned identities", async () => {
  let identity;
  const authenticate = createAuthenticator({
    issuer, audience, now: () => 1000,
    verifyAccessToken: async () => ({ ...baseClaims, user_metadata: { internalUserId: userId, isAdmin: true } }),
    resolveUser: async value => { identity = value; return { id: "not-a-uuid" }; }
  });
  await assert.rejects(() => authenticate(request), error => error.status === 403);
  assert.deepEqual(identity, { issuer, subject: "subject-123" });
});

test("fails closed when the account lookup is unavailable", async () => {
  const authenticate = createAuthenticator({
    issuer, audience, now: () => 1000,
    verifyAccessToken: async () => baseClaims,
    resolveUser: async () => { throw new Error("database unavailable"); }
  });
  await assert.rejects(() => authenticate(request), error => error.status === 503);
});

test("fails closed when the authentication clock is invalid", async () => {
  const authenticate = createAuthenticator({
    issuer, audience, now: () => NaN,
    verifyAccessToken: async () => baseClaims,
    resolveUser: async () => ({ id: userId })
  });
  await assert.rejects(() => authenticate(request), error => error.status === 503);
});
