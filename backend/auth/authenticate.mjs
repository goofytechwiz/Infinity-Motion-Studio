// Vendor-neutral authentication boundary. A provider-specific adapter must verify JWT signatures.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = (message, status = 401) => Object.assign(new Error(message), { status });

export function createAuthenticator({ verifyAccessToken, issuer, audience, resolveUser, now = () => Date.now() }) {
  if (typeof verifyAccessToken !== "function" || typeof resolveUser !== "function" || !issuer || !audience) {
    throw new TypeError("A token verifier, trusted issuer, audience, and user resolver are required.");
  }

  return async function authenticate(request) {
    const header = request?.headers?.authorization || "";
    const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(header);
    if (!match || match[1].length > 8192) throw fail("Authentication required.");

    let claims;
    try {
      claims = await verifyAccessToken(match[1], { issuer, audience });
    } catch {
      throw fail("Invalid or expired access token.");
    }
    if (!claims || typeof claims !== "object" || Array.isArray(claims)) throw fail("Invalid access token claims.");
    if (claims.iss !== issuer) throw fail("Invalid access token issuer.");
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(audience)) throw fail("Invalid access token audience.");
    if (typeof claims.sub !== "string" || !claims.sub.trim() || claims.sub.length > 255) throw fail("Access token subject is missing.");
    if (!Number.isFinite(claims.exp) || claims.exp * 1000 <= now()) throw fail("Access token has expired.");

    // Authorization identity is derived only from verified iss/sub claims.
    // User-editable profile metadata is deliberately ignored.
    let user;
    try {
      user = await resolveUser({ issuer: claims.iss, subject: claims.sub });
    } catch {
      throw fail("Unable to resolve authenticated account.", 503);
    }
    if (!user || typeof user.id !== "string" || !UUID.test(user.id)) throw fail("Authenticated account is not provisioned.", 403);
    return Object.freeze({ id: user.id, issuer: claims.iss, subject: claims.sub });
  };
}
