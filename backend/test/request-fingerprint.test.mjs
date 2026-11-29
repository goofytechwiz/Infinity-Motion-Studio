import test from "node:test";
import assert from "node:assert/strict";
import { fingerprintGenerationRequest } from "../providers/request-fingerprint.mjs";

test("fingerprints equivalent objects identically regardless of key order", () => {
  const first = { providerId: "fal", modelId: "flux", settings: { size: "square", count: 2 }, prompt: "A lighthouse" };
  const second = { prompt: "A lighthouse", settings: { count: 2, size: "square" }, modelId: "flux", providerId: "fal" };
  assert.equal(fingerprintGenerationRequest(first), fingerprintGenerationRequest(second));
});

test("changes to prompt, model, or settings change the fingerprint", () => {
  const base = { providerId: "fal", modelId: "flux", settings: { count: 1 }, prompt: "A lighthouse" };
  const original = fingerprintGenerationRequest(base);
  assert.notEqual(fingerprintGenerationRequest({ ...base, prompt: "A forest" }), original);
  assert.notEqual(fingerprintGenerationRequest({ ...base, modelId: "other-model" }), original);
  assert.notEqual(fingerprintGenerationRequest({ ...base, settings: { count: 2 } }), original);
});

test("preserves array order and normalizes negative zero", () => {
  assert.notEqual(
    fingerprintGenerationRequest({ frames: ["first", "second"] }),
    fingerprintGenerationRequest({ frames: ["second", "first"] })
  );
  assert.equal(fingerprintGenerationRequest({ value: -0 }), fingerprintGenerationRequest({ value: 0 }));
});

test("rejects non-JSON values and non-finite numbers", () => {
  assert.throws(() => fingerprintGenerationRequest({ value: undefined }), /JSON-compatible/);
  assert.throws(() => fingerprintGenerationRequest({ value: Number.NaN }), /finite/);
  assert.throws(() => fingerprintGenerationRequest({ value: 1n }), /JSON-compatible/);
  assert.throws(() => fingerprintGenerationRequest([]), /object is required/);
});
