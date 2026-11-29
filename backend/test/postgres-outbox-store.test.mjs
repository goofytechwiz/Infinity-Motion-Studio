import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresOutboxStore } from "../storage/postgres-outbox-store.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const lease = "22222222-2222-4222-8222-222222222222";

function poolFor({ rows = [{ id, job_id: lease, event_type: "submit_generation", payload: { jobId: lease }, attempts: 1, lease_token: lease }] } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [], rowCount: 0 };
      return { rows, rowCount: rows.length };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  const pool = {
    connect: async () => client,
    async query(sql, params = []) { calls.push({ sql, params }); return { rows, rowCount: rows.length }; }
  };
  return { pool, calls };
}

test("claims due and expired-lease events using skip-locked transaction", async () => {
  const { pool, calls } = poolFor();
  const rows = await createPostgresOutboxStore(pool).claimBatch({ limit: 4, leaseSeconds: 60 });
  assert.equal(rows.length, 1);
  assert.match(calls[1].sql, /FOR UPDATE SKIP LOCKED/);
  assert.match(calls[1].sql, /gen_random_uuid/);
  assert.equal(calls.at(-2).sql, "COMMIT");
});

test("rejects invalid batch and lease values before connecting", async () => {
  let connected = false;
  const store = createPostgresOutboxStore({ connect: async () => { connected = true; } });
  await assert.rejects(() => store.claimBatch({ limit: 100 }), error => error.status === 400);
  await assert.rejects(() => store.claimBatch({ leaseSeconds: 2 }), error => error.status === 400);
  assert.equal(connected, false);
});

test("acknowledges only a row with the current lease token", async () => {
  const { pool, calls } = poolFor();
  const result = await createPostgresOutboxStore(pool).markDelivered({ outboxId: id, leaseToken: lease });
  assert.deepEqual(result, { delivered: true });
  assert.match(calls[0].sql, /lease_token = \\$2/);
});

test("rejects acknowledgement after lease ownership changed", async () => {
  const { pool } = poolFor({ rows: [] });
  await assert.rejects(
    () => createPostgresOutboxStore(pool).markDelivered({ outboxId: id, leaseToken: lease }),
    error => error.status === 409
  );
});

test("moves ambiguous jobs to submission_unknown under the active lease", async () => {
  const { pool, calls } = poolFor();
  const result = await createPostgresOutboxStore(pool).markNeedsReview({
    outboxId: id, leaseToken: lease, error: "provider timeout"
  });
  assert.equal(result.status, "manual_review");
  assert.match(calls[1].sql, /status = 'manual_review'/);
  assert.match(calls[2].sql, /submission_unknown/);
  assert.equal(calls.at(-2).sql, "COMMIT");
});

test("rejects manual review after lease ownership changed", async () => {
  const { pool } = poolFor({ rows: [] });
  await assert.rejects(
    () => createPostgresOutboxStore(pool).markNeedsReview({ outboxId: id, leaseToken: lease, error: "timeout" }),
    error => error.status === 409
  );
});

test("schedules retry and permanently fails after the attempt limit", async () => {
  const { pool, calls } = poolFor({ rows: [{ status: "failed", attempts: 8 }] });
  const result = await createPostgresOutboxStore(pool).scheduleRetry({
    outboxId: id, leaseToken: lease, error: "temporary provider issue\\nwith details", delaySeconds: 45, maxAttempts: 8
  });
  assert.deepEqual(result, { status: "failed", attempts: 8 });
  assert.match(calls[0].sql, /attempts >= \\$5/);
  assert.equal(calls[0].params[2], "temporary provider issue with details");
});
