// PostgreSQL account lookup for identities already verified by authenticate.mjs.
// Provisioning is deliberately separate; this module never creates accounts implicitly.
export function createPostgresUserResolver({ query }) {
  if (typeof query !== "function") throw new TypeError("A parameterized database query function is required.");

  return async function resolveUser({ issuer, subject } = {}) {
    if (typeof issuer !== "string" || !issuer.trim() || issuer.length > 512 ||
        typeof subject !== "string" || !subject.trim() || subject !== subject.trim() || subject.length > 255) {
      throw new TypeError("A verified issuer and subject are required.");
    }

    const result = await query(
      "SELECT id FROM app_users WHERE identity_issuer = $1 AND identity_subject = $2 LIMIT 1",
      [issuer, subject]
    );
    const row = result?.rows?.[0];
    return row && typeof row.id === "string" ? { id: row.id } : null;
  };
}
