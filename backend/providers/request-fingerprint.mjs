import { createHash } from "node:crypto";

function canonicalJson(value, seen = new WeakSet()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Generation payload numbers must be finite.");
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError("Generation payload must not contain circular references.");
    seen.add(value);
    const result = "[" + value.map(item => canonicalJson(item, seen)).join(",") + "]";
    seen.delete(value);
    return result;
  }
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Generation payload must contain only plain JSON objects.");
    }
    if (seen.has(value)) throw new TypeError("Generation payload must not contain circular references.");
    seen.add(value);
    const result = "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonicalJson(value[key], seen)
    ).join(",") + "}";
    seen.delete(value);
    return result;
  }
  throw new TypeError("Generation payload must contain only JSON-compatible values.");
}

/**
 * Hash the complete normalized generation payload, not a client-supplied digest.
 * Call after provider/model/settings validation and before persisting a quote.
 */
export function fingerprintGenerationRequest(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("A generation payload object is required.");
  }
  return createHash("sha256").update(canonicalJson(payload), "utf8").digest("hex");
}
