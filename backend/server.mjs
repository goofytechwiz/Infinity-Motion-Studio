import http from "node:http";
import { timingSafeEqual, randomUUID } from "node:crypto";
import { getProviderCatalog } from "./providers/catalog.mjs";
import { validateQuoteRequest } from "./providers/quote.mjs";
import { fetchFalUnitPrice, calculateFalQuote } from "./providers/fal-pricing.mjs";

const PORT = Number(process.env.PORT || 8787);
const API_TOKEN = process.env.INFINITY_API_TOKEN || "";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "";
const SERVICE = "infinity-motion-api";
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const BODY_LIMIT = 256 * 1024;
const hits = new Map();
const issuedQuotes = new Map();
const FAL_KEY = process.env.FAL_KEY || "";

function send(res, status, body, origin) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    ...(origin ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {})
  });
  res.end(JSON.stringify(body));
}
function authorized(req) {
  if (!API_TOKEN) return false;
  const header = req.headers.authorization || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(supplied), b = Buffer.from(API_TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}
function rateAllowed(req) {
  const key = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  if (hits.size > 1000) {
    for (const [address, entry] of hits) if (now - entry.start > WINDOW_MS) hits.delete(address);
  }
  const record = hits.get(key);
  if (!record || now - record.start > WINDOW_MS) {
    hits.set(key, { start: now, count: 1 });
    return true;
  }
  record.count += 1;
  return record.count <= MAX_REQUESTS;
}
async function readJson(req) {
  const contentType = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw Object.assign(new Error("Content-Type must be application/json."), { status: 415 });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw Object.assign(new Error("Request body too large."), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid JSON body."), { status: 400 }); }
}
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  if (origin && (!ALLOWED_ORIGIN || origin !== ALLOWED_ORIGIN)) {
    send(res, 403, { error: "Origin not allowed." });
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "600",
      ...(origin ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {})
    });
    res.end();
    return;
  }
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname === "/health" && req.method === "GET") {
    send(res, 200, {
      ok: true,
      service: SERVICE,
      version: "0.1.0",
      providers: [],
      generationEnabled: false
    }, origin);
    return;
  }
  if (url.pathname === "/catalog" && req.method === "GET") {
    if (!rateAllowed(req)) {
      send(res, 429, { error: "Rate limit reached. Try again shortly." }, origin);
      return;
    }
    send(res, 200, {
      ...getProviderCatalog(),
      message: "Public model metadata only. Provider credentials, account status, pricing and generation are not exposed."
    }, origin);
    return;
  }
  if (!url.pathname.startsWith("/v1/")) {
    send(res, 404, { error: "Route not found." }, origin);
    return;
  }
  if (!rateAllowed(req)) {
    send(res, 429, { error: "Rate limit reached. Try again shortly." }, origin);
    return;
  }
  if (!authorized(req)) {
    send(res, 401, { error: "Authentication required." }, origin);
    return;
  }
  if (url.pathname === "/v1/providers" && req.method === "GET") {
    send(res, 200, { ...getProviderCatalog(), message: "Model catalog metadata only. Provider requests and paid generation remain disabled." }, origin);
    return;
  }
  if (url.pathname === "/v1/quote" && req.method === "POST") {
    let body;
    try { body = await readJson(req); }
    catch (error) { send(res, error.status || 400, { error: error.message }, origin); return; }
    const validation = validateQuoteRequest(body);
    if (!validation.ok) {
      send(res, 400, { error: validation.error, quoteIssued: false }, origin);
      return;
    }
    if (validation.providerId !== "fal") {
      send(res, 503, { error: "A live pricing adapter is not configured for this provider. No quote was issued.", quoteIssued: false, requestValidated: true, generationEnabled: false }, origin);
      return;
    }
    try {
      const pricing = await fetchFalUnitPrice(validation.modelId, FAL_KEY);
      const quote = calculateFalQuote(validation, pricing);
      const quoteId = randomUUID();
      for (const [id, record] of issuedQuotes) if (Date.now() > record.expiresAt) issuedQuotes.delete(id);
      if (issuedQuotes.size >= 1000) issuedQuotes.delete(issuedQuotes.keys().next().value);
      issuedQuotes.set(quoteId, { providerId: validation.providerId, modelId: validation.modelId, quote, expiresAt: Date.parse(quote.expiresAt) });
      send(res, 200, { quoteIssued: true, requestValidated: true, generationEnabled: false, quoteId, providerId: validation.providerId, modelId: validation.modelId, ...quote }, origin);
    } catch (error) {
      send(res, error.status || 503, { error: error.message || "Live pricing unavailable. No quote was issued.", quoteIssued: false, requestValidated: true, generationEnabled: false }, origin);
    }
    return;
  }
  if (url.pathname === "/v1/jobs" && req.method === "POST") {
    let body;
    try { body = await readJson(req); }
    catch (error) { send(res, error.status || 400, { error: error.message }, origin); return; }
    if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.quoteId !== "string" || body.confirmed !== true) {
      send(res, 400, { error: "A valid quoteId and explicit confirmed: true are required. No job was submitted." }, origin);
      return;
    }
    const issued = issuedQuotes.get(body.quoteId);
    if (!issued || Date.now() > issued.expiresAt) {
      issuedQuotes.delete(body.quoteId);
      send(res, 409, { error: "Quote not found or expired. Request a new live quote. No job was submitted." }, origin);
      return;
    }
    send(res, 503, { error: "The provider job adapter is not configured. No job was submitted and no provider was charged.", quoteValidated: true, generationEnabled: false }, origin);
    return;
  }
  send(res, 404, { error: "Route not found." }, origin);
});
server.listen(PORT, () => {
  if (!API_TOKEN) process.stderr.write("WARNING: INFINITY_API_TOKEN is unset. Protected API routes will reject all requests.\n");
  process.stdout.write(`Infinity Motion API listening on port ${PORT}. Generation is disabled.\n`);
});
