import { URL } from "node:url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BODY_LIMIT = 8 * 1024;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function send(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const contentType = String(request.headers?.["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw fail("Content-Type must be application/json.", 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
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

function exactKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}

export function createPrivateAssetRoutes({ authenticate, assetStore, rateLimit }) {
  if (typeof authenticate !== "function" || !assetStore || typeof rateLimit !== "function") {
    throw new TypeError("Verified authentication, a private asset store, and a rate-limit guard are required.");
  }
  for (const method of ["beginUpload", "completeUpload", "createDownloadUrl", "deleteAsset"]) {
    if (typeof assetStore[method] !== "function") throw new TypeError("Private asset store is missing " + method + "().");
  }

  return async function handlePrivateAssetRequest(request, response) {
    const url = new URL(request.url || "/", "http://localhost");
    const match = /^\/v1\/projects\/([0-9a-f-]{36})\/assets(?:\/([0-9a-f-]{36})(?:\/(complete|download))?)?$/.exec(url.pathname);
    if (!match) return false;

    try {
      const projectId = match[1];
      const assetId = match[2] || null;
      const action = match[3] || null;
      if (!UUID.test(projectId) || (assetId && !UUID.test(assetId))) throw fail("Invalid project or asset ID.", 400);

      let user;
      try { user = await authenticate(request); }
      catch (error) { throw fail(error?.status === 503 ? "Authentication service unavailable." : "Authentication required.", error?.status === 503 ? 503 : 401); }
      if (!user || typeof user.id !== "string" || !UUID.test(user.id)) throw fail("Authentication required.", 401);

      if (!await rateLimit({ ownerId: user.id, action: action || (assetId ? "asset" : "upload") })) {
        throw fail("Asset request limit reached. Try again shortly.", 429);
      }

      if (!assetId && !action && request.method === "POST") {
        const body = await readJson(request);
        const allowed = ["originalName", "mediaType", "contentType", "byteSize", "sha256"];
        if (!exactKeys(body, allowed) || !["originalName", "mediaType", "contentType", "byteSize"].every(key => Object.hasOwn(body, key))) {
          throw fail("Upload request contains missing or unsupported fields.", 400);
        }
        const result = await assetStore.beginUpload({
          ownerId: user.id,
          projectId,
          originalName: body.originalName,
          mediaType: body.mediaType,
          contentType: body.contentType,
          byteSize: body.byteSize,
          ...(Object.hasOwn(body, "sha256") ? { sha256: body.sha256 } : {})
        });
        send(response, 201, result);
        return true;
      }

      if (assetId && action === "complete" && request.method === "POST") {
        const body = await readJson(request);
        if (Object.keys(body).length !== 0) throw fail("Completion does not accept request fields.", 400);
        send(response, 200, await assetStore.completeUpload({ ownerId: user.id, projectId, assetId }));
        return true;
      }

      if (assetId && action === "download" && request.method === "POST") {
        const body = await readJson(request);
        if (Object.keys(body).length !== 0) throw fail("Download URL requests do not accept request fields.", 400);
        send(response, 200, await assetStore.createDownloadUrl({ ownerId: user.id, projectId, assetId }));
        return true;
      }

      if (assetId && !action && request.method === "DELETE") {
        send(response, 200, await assetStore.deleteAsset({ ownerId: user.id, projectId, assetId }));
        return true;
      }

      send(response, 405, { error: "Method not allowed." });
      return true;
    } catch (error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      const message = status === 500 ? "Asset request could not be completed." : error.message;
      send(response, status, { error: message });
      return true;
    }
  };
}
