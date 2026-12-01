import { URL } from "node:url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BODY_LIMIT = 2 * 1024 * 1024 + 16 * 1024;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  if (String(req.headers?.["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") throw fail("Content-Type must be application/json.", 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw fail("Request body too large.", 413);
    chunks.push(chunk);
  }
  if (!size) throw fail("A JSON request body is required.", 400);
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw fail("Invalid JSON body.", 400); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fail("A JSON object is required.", 400);
  return value;
}
function onlyKeys(body, keys) { return Object.keys(body).every(key => keys.includes(key)); }
function integerParam(value, fallback, min, max, label) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw fail("Invalid " + label + ".", 400);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw fail("Invalid " + label + ".", 400);
  return number;
}

export function createCloudSyncRoutes({ authenticate, workspaceStore, syncStore, rateLimit }) {
  if (typeof authenticate !== "function" || !workspaceStore || !syncStore || typeof rateLimit !== "function") throw new TypeError("Verified authentication, workspace/sync stores and a rate-limit guard are required.");
  for (const method of ["listProjects", "getProject"]) if (typeof workspaceStore[method] !== "function") throw new TypeError("Workspace store is missing " + method + "().");
  for (const method of ["registerDevice", "pullEvents", "acknowledgeDevice", "applyProjectMutation"]) if (typeof syncStore[method] !== "function") throw new TypeError("Sync store is missing " + method + "().");

  return async function handleCloudSyncRequest(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const path = url.pathname;
    const projectMatch = /^\/v1\/projects\/([0-9a-f-]{36})$/.exec(path);
    const revisionMatch = /^\/v1\/projects\/([0-9a-f-]{36})\/revisions$/.exec(path);
    const deviceAckMatch = /^\/v1\/sync\/devices\/([0-9a-f-]{36})\/ack$/.exec(path);
    const recognized = ["/v1/projects", "/v1/sync/events", "/v1/sync/devices"].includes(path) || !!projectMatch || !!revisionMatch || !!deviceAckMatch;
    if (!recognized) return false;
    try {
      let user;
      try { user = await authenticate(req); }
      catch (error) { throw fail(error?.status === 503 ? "Authentication service unavailable." : "Authentication required.", error?.status === 503 ? 503 : 401); }
      if (!user || typeof user.id !== "string" || !UUID.test(user.id)) throw fail("Authentication required.", 401);
      if (!await rateLimit({ ownerId: user.id, route: path, method: req.method })) throw fail("Sync request limit reached. Try again shortly.", 429);

      if (path === "/v1/projects" && req.method === "GET") {
        const limit = integerParam(url.searchParams.get("limit"), 50, 1, 100, "project page size");
        send(res, 200, { projects: await workspaceStore.listProjects({ ownerId: user.id, limit }) });
        return true;
      }
      if (projectMatch && req.method === "GET") {
        const projectId = projectMatch[1];
        if (!UUID.test(projectId)) throw fail("Invalid project ID.", 400);
        send(res, 200, { project: await workspaceStore.getProject({ ownerId: user.id, projectId }) });
        return true;
      }
      if (path === "/v1/sync/events" && req.method === "GET") {
        const afterSequence = integerParam(url.searchParams.get("after"), 0, 0, Number.MAX_SAFE_INTEGER, "sync cursor");
        const limit = integerParam(url.searchParams.get("limit"), 100, 1, 500, "sync page size");
        send(res, 200, await syncStore.pullEvents({ ownerId: user.id, afterSequence, limit }));
        return true;
      }
      if (path === "/v1/sync/devices" && req.method === "POST") {
        const body = await readJson(req);
        if (!onlyKeys(body, ["deviceId", "displayName"]) || !Object.hasOwn(body, "deviceId")) throw fail("Device registration contains missing or unsupported fields.", 400);
        send(res, 201, { device: await syncStore.registerDevice({ ownerId: user.id, deviceId: body.deviceId, ...(Object.hasOwn(body, "displayName") ? { displayName: body.displayName } : {}) }) });
        return true;
      }
      if (deviceAckMatch && req.method === "POST") {
        const deviceId = deviceAckMatch[1];
        if (!UUID.test(deviceId)) throw fail("Invalid device ID.", 400);
        const body = await readJson(req);
        if (!onlyKeys(body, ["sequence"]) || !Number.isSafeInteger(body.sequence) || body.sequence < 0) throw fail("A valid sequence is required.", 400);
        send(res, 200, { device: await syncStore.acknowledgeDevice({ ownerId: user.id, deviceId, sequence: body.sequence }) });
        return true;
      }
      if (revisionMatch && req.method === "POST") {
        const projectId = revisionMatch[1];
        if (!UUID.test(projectId)) throw fail("Invalid project ID.", 400);
        const body = await readJson(req);
        const keys = ["clientMutationId", "expectedHeadRevision", "schemaVersion", "document"];
        if (!onlyKeys(body, keys) || !keys.every(key => Object.hasOwn(body, key))) throw fail("Project mutation contains missing or unsupported fields.", 400);
        send(res, 200, await syncStore.applyProjectMutation({
          ownerId: user.id, projectId, clientMutationId: body.clientMutationId,
          expectedHeadRevision: body.expectedHeadRevision, schemaVersion: body.schemaVersion, document: body.document
        }));
        return true;
      }
      send(res, 405, { error: "Method not allowed." });
      return true;
    } catch (error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      send(res, status, { error: status === 500 ? "Cloud sync request could not be completed." : error.message });
      return true;
    }
  };
}
