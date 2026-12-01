import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createCloudSyncRoutes } from "../routes/cloud-sync.mjs";

const owner = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const device = "33333333-3333-4333-8333-333333333333";
const mutation = "44444444-4444-4444-8444-444444444444";
function req(method, path, body) {
  const raw = body === undefined ? "" : JSON.stringify(body);
  const request = Readable.from(raw ? [Buffer.from(raw)] : []);
  request.method = method;
  request.url = path;
  request.headers = raw ? { "content-type": "application/json" } : {};
  return request;
}
function res() {
  return { status: 0, body: "", writeHead(status) { this.status = status; }, end(value) { this.body = value || ""; } };
}
function setup({ authenticated = true, allowed = true } = {}) {
  const calls = [];
  const workspaceStore = {
    async listProjects(args) { calls.push({ method: "listProjects", args }); return []; },
    async getProject(args) { calls.push({ method: "getProject", args }); return { id: project, head_revision: 5, document: { title: "Server", shots: [{ id: "a", name: "changed" }] } }; }
  };
  const syncStore = Object.fromEntries(["registerDevice", "pullEvents", "acknowledgeDevice", "applyProjectMutation", "listProjectRevisions", "getProjectRevision", "restoreProjectRevision"].map(method => [
    method, async args => { calls.push({ method, args }); if (method === "getProjectRevision") return { revision: args.revision, document: { title: "Base", shots: [{ id: "a", name: "old" }] } }; return { ok: true }; }
  ]));
  const handle = createCloudSyncRoutes({
    authenticate: async () => { if (!authenticated) throw new Error("no session"); return { id: owner }; },
    workspaceStore, syncStore,
    rateLimit: async args => { calls.push({ method: "rateLimit", args }); return allowed; }
  });
  return { handle, calls };
}

test("unknown routes are left to the parent server", async () => {
  assert.equal(await setup().handle(req("GET", "/v1/other"), res()), false);
});

test("project list and detail always use verified owner ID", async () => {
  const s = setup();
  const list = res();
  await s.handle(req("GET", "/v1/projects?limit=20"), list);
  const detail = res();
  await s.handle(req("GET", `/v1/projects/${project}`), detail);
  assert.equal(list.status, 200);
  assert.equal(detail.status, 200);
  assert.deepEqual(s.calls.find(x => x.method === "listProjects").args, { ownerId: owner, limit: 20 });
  assert.deepEqual(s.calls.find(x => x.method === "getProject").args, { ownerId: owner, projectId: project });
});

test("project mutation derives owner from auth and rejects spoofed fields", async () => {
  const s = setup();
  const ok = res();
  await s.handle(req("POST", `/v1/projects/${project}/revisions`, {
    clientMutationId: mutation, expectedHeadRevision: 0, schemaVersion: 1, document: { title: "Test" }
  }), ok);
  assert.equal(ok.status, 200);
  assert.equal(s.calls.find(x => x.method === "applyProjectMutation").args.ownerId, owner);
  const forged = res();
  await s.handle(req("POST", `/v1/projects/${project}/revisions`, {
    ownerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", clientMutationId: mutation, expectedHeadRevision: 0, schemaVersion: 1, document: {}
  }), forged);
  assert.equal(forged.status, 400);
  assert.equal(s.calls.filter(x => x.method === "applyProjectMutation").length, 1);
});

test("device registration, cursor pull and acknowledgement use server owner", async () => {
  const s = setup();
  const registration = res();
  await s.handle(req("POST", "/v1/sync/devices", { deviceId: device, displayName: "Android" }), registration);
  const events = res();
  await s.handle(req("GET", "/v1/sync/events?after=10&limit=50"), events);
  const ack = res();
  await s.handle(req("POST", `/v1/sync/devices/${device}/ack`, { sequence: 20 }), ack);
  assert.equal(registration.status, 201);
  assert.equal(events.status, 200);
  assert.equal(ack.status, 200);
  for (const name of ["registerDevice", "pullEvents", "acknowledgeDevice"]) assert.equal(s.calls.find(x => x.method === name).args.ownerId, owner);
});

test("unauthenticated and rate-limited requests do not reach data stores", async () => {
  const denied = setup({ authenticated: false });
  const a = res();
  await denied.handle(req("GET", "/v1/projects"), a);
  assert.equal(a.status, 401);
  assert.equal(denied.calls.some(x => ["listProjects", "getProject", "applyProjectMutation"].includes(x.method)), false);
  const limited = setup({ allowed: false });
  const b = res();
  await limited.handle(req("GET", "/v1/projects"), b);
  assert.equal(b.status, 429);
  assert.equal(limited.calls.some(x => x.method === "listProjects"), false);
});

test("malformed sync cursors and extra mutation fields fail closed", async () => {
  const s = setup();
  const cursor = res();
  await s.handle(req("GET", "/v1/sync/events?after=-1"), cursor);
  assert.equal(cursor.status, 400);
  const body = res();
  await s.handle(req("POST", `/v1/projects/${project}/revisions`, {
    clientMutationId: mutation, expectedHeadRevision: 0, schemaVersion: 1, document: {}, arbitrary: "not allowed"
  }), body);
  assert.equal(body.status, 400);
});


test("revision history and restore are owner-scoped and restore as a new mutation", async () => {
  const s = setup();
  const history = res();
  await s.handle(req("GET", `/v1/projects/${project}/revisions?limit=20&before=9`), history);
  assert.equal(history.status, 200);
  assert.deepEqual(s.calls.find(x => x.method === "listProjectRevisions").args, { ownerId: owner, projectId: project, limit: 20, beforeRevision: 9 });
  const restore = res();
  await s.handle(req("POST", `/v1/projects/${project}/restore`, { sourceRevision: 2, expectedHeadRevision: 5, clientMutationId: mutation }), restore);
  assert.equal(restore.status, 200);
  assert.deepEqual(s.calls.find(x => x.method === "restoreProjectRevision").args, { ownerId: owner, projectId: project, sourceRevision: 2, expectedHeadRevision: 5, clientMutationId: mutation });
});

test("conflict comparison reports overlapping paths without auto-merging", async () => {
  const s = setup();
  const compared = res();
  await s.handle(req("POST", `/v1/projects/${project}/compare`, {
    baseRevision: 2, document: { title: "Base", shots: [{ id: "a", name: "incoming" }] }
  }), compared);
  const body = JSON.parse(compared.body);
  assert.equal(compared.status, 200);
  assert.equal(body.currentRevision, 5);
  assert.equal(body.autoMerged, false);
  assert.equal(body.requiresUserResolution, true);
  assert.ok(body.conflictingPaths.includes("/shots"));
  assert.equal(s.calls.find(x => x.method === "getProjectRevision").args.ownerId, owner);
});
