import test from "node:test";
import assert from "node:assert/strict";
import { getProviderCatalog } from "../providers/catalog.mjs";

test("catalog is descriptive and generation stays disabled", () => {
  const catalog = getProviderCatalog({});
  assert.equal(catalog.generationEnabled, false);
  assert.ok(Array.isArray(catalog.providers));
});

test("catalog includes the initial image and video models", () => {
  const catalog = getProviderCatalog({});
  const models = catalog.providers.flatMap(provider => provider.models || []);
  assert.ok(models.some(model => model.id === "fal-ai/flux/schnell" && model.mediaType === "image"));
  assert.ok(models.some(model => model.id === "minimax/h3-max-turbo/text-to-video" && model.mediaType === "video"));
});

test("provider credential presence never enables generation", () => {
  const catalog = getProviderCatalog({ FAL_KEY: "test-only-placeholder" });
  assert.equal(catalog.generationEnabled, false);
  const fal = catalog.providers.find(provider => provider.id === "fal");
  assert.equal(fal.status, "credentials-present-generation-disabled");
  assert.equal(JSON.stringify(catalog).includes("test-only-placeholder"), false);
});

test("unconfigured providers remain explicit placeholders", () => {
  const catalog = getProviderCatalog({});
  for (const id of ["kling", "runway", "luma", "pika", "ideogram", "recraft"]) {
    const provider = catalog.providers.find(item => item.id === id);
    assert.ok(provider, "missing provider " + id);
    assert.equal(provider.status, "planned");
    assert.deepEqual(provider.models, []);
  }
});
