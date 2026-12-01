import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresWorkspaceStore } from "../storage/postgres-workspace-store.mjs";
const owner = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
function fakePool(handler) {
  const calls = [];
  const client = { async query(sql, params = []) { calls.push({ sql, params }); return handler(sql, params); }, release() { calls.push({ sql: "RELEASE" }); } };
  return { calls, async query(sql, params) { calls.push({ sql, params }); return handler(sql, params); }, async connect() { calls.push({ sql: "CONNECT" }); return client; } };
}
test("workspace reads always scope by authenticated owner", async () => {
  const pool = fakePool(() => ({ rows: [{ id: project }] }));
  const store = createPostgresWorkspaceStore(pool);
  await store.listProjects({ ownerId: owner });
  await store.getProject({ ownerId: owner, projectId: project });
  const scoped = pool.calls.filter(call => call.sql.includes("WHERE"));
  assert.equal(scoped.length, 2);
  assert.deepEqual(scoped[0].params, [owner, 50]);
  assert.deepEqual(scoped[1].params, [project, owner]);
  assert.match(scoped[1].sql, /p\.owner_id = \$2/);
});
test("revision save atomically writes immutable snapshot, head and sync event", async () => {
  const pool = fakePool(sql => sql.includes("SELECT head_revision") ? { rows: [{ head_revision: 4, archived_at: null }] } : { rows: [], rowCount: 1 });
  const store = createPostgresWorkspaceStore(pool, { makeId: () => "33333333-3333-4333-8333-333333333333" });
  const result = await store.saveProjectRevision({ ownerId: owner, projectId: project, expectedHeadRevision: 4, schemaVersion: 2, document: { z: 1, a: "scene" } });
  assert.equal(result.revision, 5);
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/);
  const writes = pool.calls.filter(c => /INSERT INTO studio_project_revisions|UPDATE studio_projects|INSERT INTO studio_sync_events/.test(c.sql));
  assert.equal(writes.length, 3);
  assert.deepEqual(writes[0].params.slice(1, 6), [project, owner, 5, 4, 2]);
  assert.deepEqual(pool.calls.filter(c => ["BEGIN", "COMMIT"].includes(c.sql)).map(c => c.sql), ["BEGIN", "COMMIT"]);
});
test("cross-account, missing, archived and stale projects cannot be overwritten", async () => {
  for (const row of [undefined, { head_revision: 4, archived_at: new Date() }, { head_revision: 3, archived_at: null }]) {
    const pool = fakePool(sql => sql.includes("SELECT head_revision") ? { rows: row ? [row] : [] } : { rows: [] });
    const store = createPostgresWorkspaceStore(pool);
    await assert.rejects(store.saveProjectRevision({ ownerId: owner, projectId: project, expectedHeadRevision: 4, schemaVersion: 1, document: {} }), { status: row?.archived_at || !row ? 404 : 409 });
    assert.equal(pool.calls.some(c => c.sql.startsWith("INSERT INTO studio_project_revisions")), false);
    assert.equal(pool.calls.at(-2)?.sql, "ROLLBACK");
  }
});
test("unsafe data, oversized payloads and invalid owner IDs are rejected", async () => {
  const pool = fakePool(() => ({ rows: [{ head_revision: 0, archived_at: null }] }));
  const store = createPostgresWorkspaceStore(pool);
  await assert.rejects(store.listProjects({ ownerId: "not-an-id" }), { status: 400 });
  await assert.rejects(store.saveProjectRevision({ ownerId: owner, projectId: project, expectedHeadRevision: 0, schemaVersion: 1, document: { bad: Number.NaN } }), { status: 400 });
  await assert.rejects(store.saveProjectRevision({ ownerId: owner, projectId: project, expectedHeadRevision: 0, schemaVersion: 1, document: [] }), { status: 400 });
  await assert.rejects(store.saveProjectRevision({ ownerId: owner, projectId: project, expectedHeadRevision: 0, schemaVersion: 1, document: { data: "x".repeat(2 * 1024 * 1024) } }), { status: 413 });
});
