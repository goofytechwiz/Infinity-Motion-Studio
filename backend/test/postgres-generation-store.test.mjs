import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresGenerationStore } from "../storage/postgres-generation-store.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
const quoteId = "22222222-2222-4222-8222-222222222222";
const fingerprint = "a".repeat(64);
function fakePool({ limit = "1.0000", amount = "0.250000", used = "0", prior = null } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [], rowCount: 0 };
      if (sql.includes("FROM user_spend_policies")) return { rows: [{ currency: "USD", daily_limit: limit, enabled: true }], rowCount: 1 };
      if (sql.includes("FROM generation_jobs")) return { rows: prior ? [prior] : [], rowCount: prior ? 1 : 0 };
      if (sql.includes("FROM generation_quotes")) return { rows: [{ provider_id: "fal", model_id: "fal-ai/flux/schnell", request_fingerprint: fingerprint, amount, currency: "USD", expires_at: new Date(Date.now() + 60000).toISOString(), consumed_at: null }], rowCount: 1 };
      if (sql.includes("SUM(CASE entry_type")) return { rows: [{ used }], rowCount: 1 };
      if (sql.startsWith("UPDATE generation_quotes")) return { rows: [], rowCount: 1 };
      if (sql.startsWith("INSERT INTO generation_jobs")) return { rows: [], rowCount: 1 };
      if (sql.startsWith("INSERT INTO generation_spend_ledger")) return { rows: [], rowCount: 1 };
      if (sql.startsWith("INSERT INTO generation_job_outbox")) return { rows: [], rowCount: 1 };
      throw new Error("Unexpected SQL: " + sql);
    },
    release() { calls.push({ sql: "RELEASE", params: [] }); }
  };
  return { calls, pool: { connect: async () => client } };
}

test("reserves a quote, creates a job and writes a spend reservation in one transaction", async () => {
  const { pool, calls } = fakePool({ amount: "0.250001", limit: "1.0000" });
  const store = createPostgresGenerationStore(pool);
  const result = await store.reserveJob({ userId, quoteId, idempotencyKey: "request-1", requestFingerprint: fingerprint });
  assert.equal(result.status, "accepted");
  assert.equal(result.replayed, false);
  assert.equal(result.reservedAmount, "0.250001");
  assert.equal(result.currency, "USD");
  assert.equal(calls[0].sql, "BEGIN");
  assert.equal(calls.at(-2).sql, "COMMIT");
  assert.equal(calls.at(-1).sql, "RELEASE");
  assert.equal(calls.filter(call => call.sql.startsWith("INSERT INTO")).length, 3);
  const outbox = calls.find(call => call.sql.startsWith("INSERT INTO generation_job_outbox"));
  assert.ok(outbox, "outbox handoff is created in the same transaction");
  assert.equal(JSON.parse(outbox.params[2]).jobId, result.jobId);
});

test("rejects a quote whose fingerprint does not match the generation payload", async () => {
  const { pool, calls } = fakePool();
  const client = {
    async query(sql, params = []) {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [], rowCount: 0 };
      if (sql.includes("FROM user_spend_policies")) return { rows: [{ currency: "USD", daily_limit: "1.0000", enabled: true }], rowCount: 1 };
      if (sql.includes("FROM generation_jobs")) return { rows: [], rowCount: 0 };
      if (sql.includes("FROM generation_quotes")) return { rows: [{ provider_id: "fal", model_id: "fal-ai/flux/schnell", request_fingerprint: "c".repeat(64), amount: "0.25", currency: "USD", expires_at: new Date(Date.now() + 60000).toISOString(), consumed_at: null }], rowCount: 1 };
      throw new Error("Unexpected SQL: " + sql);
    },
    release() {}
  };
  const mismatchStore = createPostgresGenerationStore({ connect: async () => client });
  await assert.rejects(
    () => mismatchStore.reserveJob({ userId, quoteId, idempotencyKey: "request-fingerprint-mismatch", requestFingerprint: fingerprint }),
    error => error.status === 409 && /does not match/.test(error.message)
  );
});

test("uses exact decimal arithmetic and rolls back when the daily cap would be exceeded", async () => {
  const { pool, calls } = fakePool({ amount: "0.000002", used: "0.999999", limit: "1.0000" });
  const store = createPostgresGenerationStore(pool);
  await assert.rejects(
    () => store.reserveJob({ userId, quoteId, idempotencyKey: "request-2", requestFingerprint: fingerprint }),
    error => error.status === 403 && /daily generation spending limit/.test(error.message)
  );
  assert.equal(calls.some(call => call.sql.startsWith("INSERT INTO")), false);
  assert.equal(calls.some(call => call.sql === "ROLLBACK"), true);
});

test("returns an existing matching idempotent job without consuming another quote", async () => {
  const prior = { id: "33333333-3333-4333-8333-333333333333", status: "queued", request_fingerprint: fingerprint };
  const { pool, calls } = fakePool({ prior });
  const store = createPostgresGenerationStore(pool);
  const result = await store.reserveJob({ userId, quoteId, idempotencyKey: "request-3", requestFingerprint: fingerprint });
  assert.deepEqual(result, { jobId: prior.id, status: "queued", replayed: true });
  assert.equal(calls.some(call => call.sql.includes("FROM generation_quotes")), false);
  assert.equal(calls.some(call => call.sql.startsWith("INSERT INTO")), false);
});

test("rejects reuse of an idempotency key with a different request fingerprint", async () => {
  const prior = { id: "33333333-3333-4333-8333-333333333333", status: "queued", request_fingerprint: "b".repeat(64) };
  const { pool, calls } = fakePool({ prior });
  const store = createPostgresGenerationStore(pool);
  await assert.rejects(
    () => store.reserveJob({ userId, quoteId, idempotencyKey: "request-4", requestFingerprint: fingerprint }),
    error => error.status === 409
  );
  assert.equal(calls.some(call => call.sql.startsWith("INSERT INTO")), false);
});

test("validates identifiers and idempotency input before opening a transaction", async () => {
  let connected = false;
  const store = createPostgresGenerationStore({ connect: async () => { connected = true; throw new Error("unexpected"); } });
  await assert.rejects(() => store.reserveJob({ userId: "bad", quoteId, idempotencyKey: "x", requestFingerprint: fingerprint }), error => error.status === 400);
  assert.equal(connected, false);
});
