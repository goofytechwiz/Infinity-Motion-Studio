import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const problem = (message, status) => Object.assign(new Error(message), { status });
function toMicros(value) {
  const match = /^(\\d+)(?:\\.(\\d{1,6}))?$/.exec(String(value));
  if (!match) throw problem("A monetary value must be a non-negative decimal with at most six places.", 400);
  return BigInt(match[1]) * 1000000n + BigInt((match[2] || "").padEnd(6, "0"));
}
function sameMoney(a, b) {
  try { return toMicros(a) === toMicros(b); } catch { return false; }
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

/**
 * Reconcile one reserved job exactly once. A completed job releases the full
 * reservation and records the provider's actual charge. A failed job releases
 * the reservation without recording a charge. Caller must supply actual cost
 * from trusted provider billing/usage data, never from the browser.
 */
export function createPostgresGenerationSettlementStore(pool) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL-compatible pool is required.");

  return {
    async settleJob({ userId, jobId, outcome, actualAmount }) {
      if (!UUID.test(userId || "") || !UUID.test(jobId || "")) throw problem("Valid user and job IDs are required.", 400);
      if (!["completed", "failed"].includes(outcome)) throw problem("Settlement outcome must be completed or failed.", 400);
      if (outcome === "failed" && !sameMoney(actualAmount ?? "0", "0")) {
        throw problem("A failed job cannot record a provider generation charge.", 400);
      }
      const actual = outcome === "failed" ? 0n : toMicros(actualAmount);
      const actualText = (actual / 1000000n).toString() + "." + (actual % 1000000n).toString().padStart(6, "0");

      return transaction(pool, async client => {
        const jobResult = await client.query(
          "SELECT id, status FROM generation_jobs WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [jobId, userId]
        );
        if (!jobResult.rows[0]) throw problem("Generation job not found for this account.", 404);

        const priorResult = await client.query(
          "SELECT outcome, actual_amount, currency, reserved_amount FROM generation_job_settlements WHERE job_id = $1",
          [jobId]
        );
        const prior = priorResult.rows[0];
        if (prior) {
          if (prior.outcome !== outcome || !sameMoney(prior.actual_amount, actualText)) {
            throw problem("This job has already been settled with different billing data.", 409);
          }
          return { jobId, status: outcome, replayed: true, actualAmount: String(prior.actual_amount), currency: prior.currency };
        }

        const reservationResult = await client.query(
          "SELECT amount, currency FROM generation_spend_ledger WHERE job_id = $1 AND user_id = $2 AND entry_type = 'reservation' FOR UPDATE",
          [jobId, userId]
        );
        const reservation = reservationResult.rows[0];
        if (!reservation) throw problem("The job has no spend reservation to settle.", 409);

        const reserved = toMicros(reservation.amount);
        const reservedText = (reserved / 1000000n).toString() + "." + (reserved % 1000000n).toString().padStart(6, "0");
        await client.query(
          "INSERT INTO generation_job_settlements (id, job_id, user_id, outcome, reserved_amount, actual_amount, currency) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [randomUUID(), jobId, userId, outcome, reservedText, actualText, reservation.currency]
        );
        await client.query(
          "INSERT INTO generation_spend_ledger (user_id, job_id, amount, currency, entry_type) VALUES ($1, $2, $3, $4, 'release')",
          [userId, jobId, reservedText, reservation.currency]
        );
        if (actual > 0n) {
          await client.query(
            "INSERT INTO generation_spend_ledger (user_id, job_id, amount, currency, entry_type) VALUES ($1, $2, $3, $4, 'final_charge')",
            [userId, jobId, actualText, reservation.currency]
          );
        }
        await client.query(
          "UPDATE generation_jobs SET status = $1, updated_at = now() WHERE id = $2 AND user_id = $3",
          [outcome, jobId, userId]
        );
        return { jobId, status: outcome, replayed: false, reservedAmount: reservedText, actualAmount: actualText, currency: reservation.currency };
      });
    }
  };
}
