import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createPrivateAssetRoutes } from "../routes/private-assets.mjs";

const ownerA = "11111111-1111-4111-8111-111111111111";
const ownerB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const project = "22222222-2222-4222-8222-222222222222";
const asset = "33333333-3333-4333-8333-333333333333";

function request(method, path, body, headers = {}) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  const req = Readable.from(payload ? [Buffer.from(payload)] : []);
  req.method = method;
  req.url = path;
  req.headers = { ...(payload ? { "content-type": "application/json" } : {}), ...headers };
  return req;
}
function response() {
  return {
    status: 0,
    headers: {},
    body: "",
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body || ""; }
  };
}
function setup({ authenticated = true, allow = true } = {}) {
  const calls = [];
  const assetStore = Object.fromEntries(["beginUpload", "completeUpload", "createDownloadUrl", "deleteAsset"].map(method => [
    method, async args => { calls.push({ method, args }); return { ok: true, method }; }
  ]));
  const handle = createPrivateAssetRoutes({
    authenticate: async () => {
      if (!authenticated) throw Object.assign(new Error("bad token"), { status: 401 });
      return { id: ownerA };
    },
    assetStore,
    rateLimit: async args => { calls.push({ method: "rateLimit", args }); return allow; }
  });
  return { handle, calls };
}

test("unmatched routes are left for the parent server", async () => {
  const s = setup();
  assert.equal(await s.handle(request("GET", "/v1/projects/not-a-project/assets"), response()), false);
});

test("upload derives owner from verified identity and rejects client-supplied owner IDs", async () => {
  const s = setup();
  const res = response();
  await s.handle(request("POST", `/v1/projects/${project}/assets`, {
    originalName: "scene.png", mediaType: "image", contentType: "image/png", byteSize: 2048
  }), res);
  assert.equal(res.status, 201);
  const call = s.calls.find(item => item.method === "beginUpload");
  assert.equal(call.args.ownerId, ownerA);
  assert.equal(call.args.projectId, project);
  const forged = response();
  await s.handle(request("POST", `/v1/projects/${project}/assets`, {
    ownerId: ownerB, originalName: "scene.png", mediaType: "image", contentType: "image/png", byteSize: 2048
  }), forged);
  assert.equal(forged.status, 400);
  assert.equal(s.calls.filter(item => item.method === "beginUpload").length, 1);
});

test("unauthenticated requests never reach the asset store", async () => {
  const s = setup({ authenticated: false });
  const res = response();
  await s.handle(request("DELETE", `/v1/projects/${project}/assets/${asset}`), res);
  assert.equal(res.status, 401);
  assert.equal(s.calls.some(item => ["beginUpload", "completeUpload", "createDownloadUrl", "deleteAsset"].includes(item.method)), false);
});

test("complete, download and delete are owner-scoped", async () => {
  const s = setup();
  for (const [method, path, body] of [
    ["POST", `/v1/projects/${project}/assets/${asset}/complete`, {}],
    ["POST", `/v1/projects/${project}/assets/${asset}/download`, {}],
    ["DELETE", `/v1/projects/${project}/assets/${asset}`, undefined]
  ]) {
    const res = response();
    await s.handle(request(method, path, body), res);
    assert.equal(res.status, 200);
  }
  const actions = s.calls.filter(item => ["completeUpload", "createDownloadUrl", "deleteAsset"].includes(item.method));
  assert.deepEqual(actions.map(item => item.method), ["completeUpload", "createDownloadUrl", "deleteAsset"]);
  for (const item of actions) {
    assert.equal(item.args.ownerId, ownerA);
    assert.equal(item.args.projectId, project);
    assert.equal(item.args.assetId, asset);
  }
});

test("unsupported fields, wrong content type and invalid method fail closed", async () => {
  const s = setup();
  const extra = response();
  await s.handle(request("POST", `/v1/projects/${project}/assets`, {
    originalName: "x.png", mediaType: "image", contentType: "image/png", byteSize: 1, arbitrary: true
  }), extra);
  assert.equal(extra.status, 400);
  const contentType = response();
  await s.handle(request("POST", `/v1/projects/${project}/assets`, {}, { "content-type": "text/plain" }), contentType);
  assert.equal(contentType.status, 415);
  const method = response();
  await s.handle(request("GET", `/v1/projects/${project}/assets`), method);
  assert.equal(method.status, 405);
});

test("per-account rate limiter blocks before asset-store operations", async () => {
  const s = setup({ allow: false });
  const res = response();
  await s.handle(request("DELETE", `/v1/projects/${project}/assets/${asset}`), res);
  assert.equal(res.status, 429);
  assert.equal(s.calls.some(item => ["beginUpload", "completeUpload", "createDownloadUrl", "deleteAsset"].includes(item.method)), false);
});
