import { randomUUID } from "node:crypto";

const problem = (message, status = 503) => Object.assign(new Error(message), { status });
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
function validateId(value, label) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw problem(`A valid ${label} is required.`, 400);
  }
}
function safeError(error) {
  const message = error instanceof Error ? error.message : String(error || "Unknown worker error");
  return message.replace(/[\r\n\t]+/g, " ").slice(0, 500);
}

export function createPostgresOutboxStore(pool) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL-compatible pool is required.");
  return {
    async claimBatch({ limit = 5, leaseSeconds = 90 } = {}) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw problem("Batch limit must be between 1 and 50.", 400);
      if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 900) throw problem("Lease must be between 15 and 900 seconds.", 400);
      return transaction(pool, async client => {
        const result = await client.query(
          `WITH candidates AS (
             SELECT id FROM generation_job_outbox
             WHERE (status = 'pending' AND available_at <= now())
                OR (status = 'processing' AND locked_at < now() - ($2::int * interval '1 second'))
             ORDER BY available_at, created_at
             LIMIT $1
             FOR UPDATE SKIP LOCKED
           )
           UPDATE generation_job_outbox AS o
           SET status = 'processing', attempts = o.attempts + 1,
               locked_at = now(), lease_token = gen_random_uuid(),
               last_error = NULL
           FROM candidates
           WHERE o.id = candidates.id
           RETURNING o.id, o.job_id, o.event_type, o.payload, o.attempts,
                     o.lease_token, o.locked_at`,
          [limit, leaseSeconds]
        );
        return result.rows;
      });
    },

    async markDelivered({ outboxId, leaseToken }) {
      validateId(outboxId, "outbox ID");
      validateId(leaseToken, "lease token");
      const result = await pool.query(
        "UPDATE generation_job_outbox SET status = 'delivered', delivered_at = now(), locked_at = NULL, lease_token = NULL, last_error = NULL WHERE id = $1 AND status = 'processing' AND lease_token = $2",
        [outboxId, leaseToken]
      );
      if (result.rowCount !== 1) throw problem("Outbox lease was lost before delivery acknowledgement.", 409);
      return { delivered: true };
    },

    async markNeedsReview({ outboxId, leaseToken, error }) {
      validateId(outboxId, "outbox ID");
      validateId(leaseToken, "lease token");
      return transaction(pool, async client => {
        const result = await client.query(
          "UPDATE generation_job_outbox SET status = 'manual_review', locked_at = NULL, lease_token = NULL, last_error = $3 WHERE id = $1 AND status = 'processing' AND lease_token = $2 RETURNING job_id",
          [outboxId, leaseToken, safeError(error)]
        );
        if (result.rowCount !== 1) throw problem("Outbox lease was lost before manual-review handoff.", 409);
        await client.query(
          "UPDATE generation_jobs SET status = 'submission_unknown', error_code = 'submission_ambiguous', updated_at = now() WHERE id = $1 AND status IN ('accepted', 'submitting', 'submission_unknown')",
          [result.rows[0].job_id]
        );
        return { status: "manual_review", jobId: result.rows[0].job_id };
      });
    },

    async scheduleRetry({ outboxId, leaseToken, error, delaySeconds = 30, maxAttempts = 8 }) {
      validateId(outboxId, "outbox ID");
      validateId(leaseToken, "lease token");
      if (!Number.isInteger(delaySeconds) || delaySeconds < 1 || delaySeconds > 86400) throw problem("Retry delay is out of range.", 400);
      if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 50) throw problem("Maximum attempts is out of range.", 400);
      const result = await pool.query(
        `UPDATE generation_job_outbox
         SET status = CASE WHEN attempts >= $5 THEN 'failed' ELSE 'pending' END,
             available_at = now() + ($4::int * interval '1 second'),
             locked_at = NULL, lease_token = NULL, last_error = $3
         WHERE id = $1 AND status = 'processing' AND lease_token = $2
         RETURNING status, attempts`,
        [outboxId, leaseToken, safeError(error), delaySeconds, maxAttempts]
      );
      if (result.rowCount !== 1) throw problem("Outbox lease was lost before retry scheduling.", 409);
      return { status: result.rows[0].status, attempts: result.rows[0].attempts };
    }
  };
}
