import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresGenerationSettlementStore } from "../storage/postgres-generation-settlement-store.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
const jobId = "33333333-3333-4333-8333-333333333333";

function fakePool({ prior = null, reservation = { amount: "0.250000", currency: "USD" } } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.includes("FROM generation_jobs")) return { rows: [{ id: jobId, status: "running" }], rowCount: 1 };
      if (sql.includes("FROM generation_job_settlements")) return { rows: prior ? [prior] : [], rowCount: prior ? 1 : 0 };
      if (sql.includes("FROM generation_spend_ledger")) return { rows: reservation ? [reservation] : [], rowCount: reservation ? 1 : 0 };
      if (sql.startsWith("INSERT INTO") || sql.startsWith("UPDATE generation_jobs")) return { rows: [], rowCount: 1 };
      throw new Error("Unexpected SQL: " + sql);
    },
    release() { calls.push({ sql: "RELEASE", params: [] }); }
  };
  return { pool: { connect: async () => client }, calls };
}

test("completed job releases its reservation and records actual charge once", async () => {
  const { pool, calls } = fakePool();
  const store = createPostgresGenerationSettlementStore(pool);
  const result = await store.settleJob({ userId, jobId, outcome: "completed", actualAmount: "0.180000" });
  assert.equal(result.replayed, false);
  assert.equal(result.reservedAmount, "0.250000");
  assert.equal(result.actualAmount, "0.180000");
  assert.equal(calls.filter(x => x.sql.includes("'release'")).length, 1);
  assert.equal(calls.filter(x => x.sql.includes("'final_charge'")).length, 1);
  assert.equal(calls.at(-2).sql, "COMMIT");
});

test("failed job releases reservation without final charge", async () => {
  const { pool, calls } = fakePool();
  const store = createPostgresGenerationSettlementStore(pool);
  const result = await store.settleJob({ userId, jobId, outcome: "failed", actualAmount: "0" });
  assert.equal(result.status, "failed");
  assert.equal(calls.filter(x => x.sql.includes("'release'")).length, 1);
  assert.equal(calls.some(x => x.sql.includes("'final_charge'")), false);
});

test("identical settlement retry is idempotent", async () => {
  const prior = { outcome: "completed", actual_amount: "0.180000", reserved_amount: "0.250000", currency: "USD" };
  const { pool, calls } = fakePool({ prior });
  const result = await createPostgresGenerationSettlementStore(pool).settleJob({
    userId, jobId, outcome: "completed", actualAmount: "0.18"
  });
  assert.equal(result.replayed, true);
  assert.equal(calls.some(x => x.sql.startsWith("INSERT INTO")), false);
});

test("conflicting settlement retry is rejected", async () => {
  const prior = { outcome: "completed", actual_amount: "0.180000", reserved_amount: "0.250000", currency: "USD" };
  const { pool, calls } = fakePool({ prior });
  await assert.rejects(
    () => createPostgresGenerationSettlementStore(pool).settleJob({ userId, jobId, outcome: "completed", actualAmount: "0.19" }),
    error => error.status === 409
  );
  assert.equal(calls.some(x => x.sql.startsWith("INSERT INTO")), false);
});

test("failed jobs can record a provider-reported partial charge", async () => {
  const { pool, calls } = fakePool();
  const result = await createPostgresGenerationSettlementStore(pool).settleJob({
    userId, jobId, outcome: "failed", actualAmount: "0.035"
  });
  assert.equal(result.actualAmount, "0.035000");
  assert.equal(calls.filter(x => x.sql.includes("'release'")).length, 1);
  assert.equal(calls.filter(x => x.sql.includes("'final_charge'")).length, 1);
});

test("rejects invalid money before connecting", async () => {
  let connected = false;
  const store = createPostgresGenerationSettlementStore({ connect: async () => { connected = true; } });
  await assert.rejects(() => store.settleJob({ userId, jobId, outcome: "completed", actualAmount: "-1" }), /non-negative decimal/);
  assert.equal(connected, false);
});
