import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const problem = (message, status) => Object.assign(new Error(message), { status });
function toMicros(value) {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(value));
  if (!match) throw problem("A monetary value is not a valid non-negative decimal.", 503);
  return BigInt(match[1]) * 1000000n + BigInt((match[2] || "").padEnd(6, "0"));
}

async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally {
    client.release();
  }
}

export function createPostgresGenerationStore(pool) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL-compatible pool is required.");

  return {
    async reserveJob({ userId, quoteId, idempotencyKey, requestFingerprint }) {
      if (!UUID.test(userId || "") || !UUID.test(quoteId || "")) throw problem("Valid user and quote IDs are required.", 400);
      if (typeof idempotencyKey !== "string" || !idempotencyKey.trim() || idempotencyKey.length > 128) throw problem("A valid idempotency key is required.", 400);
      if (typeof requestFingerprint !== "string" || !/^[a-f0-9]{64}$/i.test(requestFingerprint)) throw problem("A SHA-256 request fingerprint is required.", 400);

      return transaction(pool, async client => {
        // Lock the user's policy row first so concurrent requests cannot race the spend cap.
        const policyResult = await client.query(
          "SELECT currency, daily_limit, enabled FROM user_spend_policies WHERE user_id = $1 FOR UPDATE",
          [userId]
        );
        const policy = policyResult.rows[0];
        if (!policy || policy.enabled !== true) throw problem("Generation spending is not enabled for this account.", 403);

        const priorResult = await client.query(
          "SELECT id, status, request_fingerprint FROM generation_jobs WHERE user_id = $1 AND idempotency_key = $2",
          [userId, idempotencyKey]
        );
        const prior = priorResult.rows[0];
        if (prior) {
          if (prior.request_fingerprint !== requestFingerprint) throw problem("Idempotency key was already used for a different request.", 409);
          return { jobId: prior.id, status: prior.status, replayed: true };
        }

        const quoteResult = await client.query(
          "SELECT provider_id, model_id, request_fingerprint, amount, currency, expires_at, consumed_at FROM generation_quotes WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [quoteId, userId]
        );
        const quote = quoteResult.rows[0];
        if (!quote) throw problem("Quote not found for this account.", 404);
        if (quote.consumed_at) throw problem("Quote has already been used.", 409);
        if (quote.request_fingerprint !== requestFingerprint) throw problem("Quote does not match the requested generation payload.", 409);
        const expiresAt = new Date(quote.expires_at).getTime();
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw problem("Quote has expired or has an invalid expiry.", 409);
        if (quote.currency !== policy.currency) throw problem("Quote currency does not match the account spend policy.", 409);

        const spendResult = await client.query(
          "SELECT COALESCE(SUM(CASE entry_type WHEN 'reservation' THEN amount WHEN 'final_charge' THEN amount WHEN 'release' THEN -amount WHEN 'adjustment' THEN amount ELSE 0 END), 0) AS used FROM generation_spend_ledger WHERE user_id = $1 AND created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')",
          [userId]
        );
        const used = toMicros(spendResult.rows[0]?.used || "0");
        const amount = toMicros(quote.amount);
        const limit = toMicros(policy.daily_limit);
        if (used + amount > limit) throw problem("This job would exceed the account's daily generation spending limit.", 403);

        const jobId = randomUUID();
        const consumed = await client.query(
          "UPDATE generation_quotes SET consumed_at = now() WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL",
          [quoteId, userId]
        );
        if (consumed.rowCount !== 1) throw problem("Quote was consumed by another request.", 409);
        await client.query(
          "INSERT INTO generation_jobs (id, user_id, quote_id, idempotency_key, provider_id, status, request_fingerprint) VALUES ($1, $2, $3, $4, $5, 'accepted', $6)",
          [jobId, userId, quoteId, idempotencyKey, quote.provider_id, requestFingerprint]
        );
        await client.query(
          "INSERT INTO generation_spend_ledger (user_id, job_id, amount, currency, entry_type) VALUES ($1, $2, $3, $4, 'reservation')",
          [userId, jobId, String(quote.amount), quote.currency]
        );
        // Persist the submission handoff in the same transaction as the job and reservation.
        await client.query(
          "INSERT INTO generation_job_outbox (id, job_id, event_type, payload, status) VALUES ($1, $2, 'submit_generation', $3::jsonb, 'pending')",
          [randomUUID(), jobId, JSON.stringify({ jobId })]
        );
        return { jobId, status: "accepted", replayed: false, reservedAmount: String(quote.amount), currency: quote.currency, modelId: quote.model_id };
      });
    }
  };
}
