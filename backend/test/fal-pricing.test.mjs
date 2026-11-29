import test from "node:test";
import assert from "node:assert/strict";
import { fetchFalUnitPrice, calculateFalQuote } from "../providers/fal-pricing.mjs";

test("pricing lookup requires a server-side key", async () => {
  await assert.rejects(() => fetchFalUnitPrice("fal-ai/flux/schnell", ""), /FAL_KEY is not configured/);
});

test("pricing lookup requests the exact endpoint and parses the live unit price", async () => {
  let requested;
  const result = await fetchFalUnitPrice("fal-ai/flux/schnell", "server-secret", async (url, options) => {
    requested = { url: String(url), authorization: options.headers.Authorization };
    return { ok: true, json: async () => ({ prices: [{ endpoint_id: "fal-ai/flux/schnell", unit_price: 0.003, unit: "image", currency: "USD" }] }) };
  });
  assert.match(requested.url, /endpoint_id=fal-ai%2Fflux%2Fschnell/);
  assert.equal(requested.authorization, "Key server-secret");
  assert.equal(result.unitPrice, 0.003);
  assert.equal(result.unit, "image");
});

test("pricing lookup fails closed on provider errors and incomplete responses", async () => {
  await assert.rejects(() => fetchFalUnitPrice("model", "key", async () => ({ ok: false })), /pricing is unavailable/);
  await assert.rejects(() => fetchFalUnitPrice("model", "key", async () => ({ ok: true, json: async () => ({ prices: [] }) })), /incomplete or unsupported/);
});

test("calculates image and video quotes using provider billing units", () => {
  const image = { mediaType: "image", settings: { outputs: 2, imageSize: "square" } };
  const imageQuote = calculateFalQuote(image, { unitPrice: 0.003, unit: "image" }, 0);
  assert.equal(imageQuote.amount, 0.006);
  assert.equal(imageQuote.quantity, 2);
  const video = { mediaType: "video", modelId: "minimax/h3-max-turbo/text-to-video", settings: { durationSeconds: 5 } };
  const videoQuote = calculateFalQuote(video, { unitPrice: 0.01875, unit: "seconds" }, 0);
  assert.equal(videoQuote.amount, 0.106875);
  assert.equal(videoQuote.quantity, 5.7);
  assert.equal(videoQuote.requestedQuantity, 5);
  assert.equal(videoQuote.durationBufferSeconds, 0.7);
  assert.equal(videoQuote.expiresAt, new Date(300000).toISOString());
});

test("refuses megapixel billing without exact output dimensions and rejects unknown units", () => {
  const image = { mediaType: "image", settings: { outputs: 1, imageSize: "landscape_16_9" } };
  assert.throws(() => calculateFalQuote(image, { unitPrice: 0.003, unit: "megapixels" }, 0), /exact output dimensions are not yet available/);
  assert.throws(() => calculateFalQuote(image, { unitPrice: 1, unit: "request" }), /Unsupported provider billing unit/);
});
