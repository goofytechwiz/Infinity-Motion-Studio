import { randomUUID } from "node:crypto";

// Creates or retrieves an internal account only after the caller has verified
// the identity provider's token signature and claims.
export function createPostgresAccountProvisioner({ transaction, makeId = randomUUID }) {
  if (typeof transaction !== "function" || typeof makeId !== "function") {
    throw new TypeError("A trusted database transaction function and UUID factory are required.");
  }

  return async function provisionVerifiedIdentity({ issuer, subject } = {}) {
    if (typeof issuer !== "string" || !issuer.trim() || issuer.length > 512 ||
        typeof subject !== "string" || !subject.trim() || subject !== subject.trim() || subject.length > 255) {
      throw new TypeError("A verified issuer and subject are required.");
    }

    return transaction(async tx => {
      if (!tx || typeof tx.query !== "function") throw new TypeError("Transaction must provide a parameterized query function.");
      const id = makeId();
      const inserted = await tx.query(
        "INSERT INTO app_users (id, identity_issuer, identity_subject) VALUES ($1, $2, $3) ON CONFLICT (identity_issuer, identity_subject) DO NOTHING RETURNING id",
        [id, issuer, subject]
      );
      if (inserted?.rows?.[0]?.id) return { id: inserted.rows[0].id, created: true };

      const existing = await tx.query(
        "SELECT id FROM app_users WHERE identity_issuer = $1 AND identity_subject = $2 LIMIT 1",
        [issuer, subject]
      );
      const row = existing?.rows?.[0];
      if (!row || typeof row.id !== "string") throw new Error("Verified identity could not be provisioned.");
      return { id: row.id, created: false };
    });
  };
}
