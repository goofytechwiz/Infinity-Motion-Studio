import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createPostgresSyncStore } from "../storage/postgres-sync-store.mjs";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const project = "22222222-2222-4222-8222-222222222222";
const device = "33333333-3333-4333-8333-333333333333";
const mutation = "44444444-4444-4444-8444-444444444444";

function poolFactory({ head = 3, prior = null, maxSequence = 12, ack = 4, deviceOwner = owner } = {}) {
  const calls = [];
  let receipt = prior;
  let revision = head;
  let ackValue = ack;
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
      if (sql.includes("INSERT INTO studio_sync_mutations")) {
        if (receipt) return { rows: [] };
        receipt = { project_id: params[3], request_sha256: params[4], state: "processing" };
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("SELECT project_id, request_sha256")) return { rows: receipt ? [receipt] : [] };
      if (sql.includes("SELECT head_revision")) return { rows: [{ head_revision: revision, archived_at: null }] };
      if (sql.includes("UPDATE studio_projects")) { revision = params[2]; return { rows: [] }; }
      if (sql.includes("UPDATE studio_sync_mutations")) {
        receipt = { ...receipt, state: "completed", result_revision: params[3], result_payload: JSON.parse(params[4]) };
        return { rows: [] };
      }
      if (sql.includes("SELECT id, last_acknowledged_sequence")) return { rows: deviceOwner === owner ? [{ id: device, last_acknowledged_sequence: ackValue }] : [] };
      if (sql.includes("SELECT COALESCE(MAX(sequence)")) return { rows: [{ max_sequence: maxSequence }] };
      if (sql.includes("UPDATE studio_sync_devices")) { ackValue = params[2]; return { rows: [{ id: device, last_acknowledged_sequence: ackValue }] }; }
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("INSERT INTO studio_sync_devices")) return { rows: [{ id: device, display_name: params[2], last_acknowledged_sequence: 0 }] };
      if (sql.includes("SELECT sequence")) return { rows: [{ sequence: 10, project_id: project, revision: 4, event_type: "project_updated" }] };
      return { rows: [] };
    },
    async connect() { calls.push({ sql: "CONNECT" }); return client; }
  };
}

test("project mutation commits snapshot, head, event and idempotency receipt together", async () => {
  const pool = poolFactory();
  const store = createPostgresSyncStore(pool, { makeId: () => "55555555-5555-4555-8555-555555555555" });
  const result = await store.applyProjectMutation({
    ownerId: owner, projectId: project, clientMutationId: mutation,
    expectedHeadRevision: 3, schemaVersion: 2, document: { title: "Film", shots: [1, 2] }
  });
  assert.equal(result.revision, 4);
  assert.equal(result.replayed, false);
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/);
  for (const sql of ["INSERT INTO studio_sync_mutations", "INSERT INTO studio_project_revisions", "UPDATE studio_projects", "INSERT INTO studio_sync_events", "UPDATE studio_sync_mutations SET state = 'completed'"]) {
    assert.ok(pool.calls.some(call => call.sql.includes(sql)), sql);
  }
  assert.deepEqual(pool.calls.filter(call => ["BEGIN", "COMMIT"].includes(call.sql)).map(call => call.sql), ["BEGIN", "COMMIT"]);
});

test("matching completed mutation retries return the saved result without another revision", async () => {
  const document = { title: "Same" };
  const serialized = JSON.stringify(document);
  const requestHash = createHash("sha256").update(JSON.stringify({ projectId: project, expectedHeadRevision: 3, schemaVersion: 1, document: serialized })).digest("hex");
  const resultPayload = { projectId: project, revision: 4, parentRevision: 3, contentSha256: "a".repeat(64) };
  const pool = poolFactory({ prior: { project_id: project, request_sha256: requestHash, state: "completed", result_payload: resultPayload } });
  const store = createPostgresSyncStore(pool);
  const result = await store.applyProjectMutation({ ownerId: owner, projectId: project, clientMutationId: mutation, expectedHeadRevision: 3, schemaVersion: 1, document });
  assert.equal(result.replayed, true);
  assert.equal(result.revision, 4);
  assert.equal(pool.calls.some(call => call.sql.includes("INSERT INTO studio_project_revisions")), false);
});

test("reused mutation ID with different request hash is rejected", async () => {
  const pool = poolFactory({ prior: { project_id: other, request_sha256: "b".repeat(64), state: "completed", result_payload: {} } });
  const store = createPostgresSyncStore(pool);
  await assert.rejects(store.applyProjectMutation({ ownerId: owner, projectId: project, clientMutationId: mutation, expectedHeadRevision: 3, schemaVersion: 1, document: {} }), { status: 409 });
  assert.equal(pool.calls.some(call => call.sql.includes("INSERT INTO studio_project_revisions")), false);
});

test("uncertain processing receipt requires reconciliation instead of blind replay", async () => {
  const pool = poolFactory({ prior: { project_id: project, request_sha256: null, state: "processing" } });
  const store = createPostgresSyncStore(pool);
  await assert.rejects(store.applyProjectMutation({ ownerId: owner, projectId: project, clientMutationId: mutation, expectedHeadRevision: 3, schemaVersion: 1, document: {} }), { status: 409 });
});

test("event pull uses owner-scoped server sequence cursors", async () => {
  const pool = poolFactory();
  const store = createPostgresSyncStore(pool);
  const result = await store.pullEvents({ ownerId: owner, afterSequence: 9, limit: 50 });
  assert.equal(result.nextSequence, 10);
  assert.equal(result.events.length, 1);
  assert.deepEqual(pool.calls[0].params, [owner, 9, 50]);
});

test("device acknowledgements are monotonic and cannot exceed known owner events", async () => {
  const pool = poolFactory({ ack: 4, maxSequence: 12 });
  const store = createPostgresSyncStore(pool);
  const result = await store.acknowledgeDevice({ ownerId: owner, deviceId: device, sequence: 2 });
  assert.equal(result.last_acknowledged_sequence, 4);
  await assert.rejects(store.acknowledgeDevice({ ownerId: owner, deviceId: device, sequence: 13 }), { status: 409 });
});

test("device registration rejects malformed identity and validates display name", async () => {
  const pool = poolFactory();
  const store = createPostgresSyncStore(pool);
  await assert.rejects(store.registerDevice({ ownerId: owner, deviceId: "bad" }), { status: 400 });
  await assert.rejects(store.registerDevice({ ownerId: owner, deviceId: device, displayName: "x".repeat(81) }), { status: 400 });
  const result = await store.registerDevice({ ownerId: owner, deviceId: device, displayName: "Android phone" });
  assert.equal(result.display_name, "Android phone");
});
