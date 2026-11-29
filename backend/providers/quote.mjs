// Server-side request validation for future live quotes. No provider calls or prices here.
import { getProviderCatalog } from "./catalog.mjs";
const fail = (message) => ({ ok: false, error: message });
export function validateQuoteRequest(input, catalog = getProviderCatalog({})) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail("A JSON object is required.");
  const { providerId, modelId, mediaType, settings = {} } = input;
  if (typeof providerId !== "string" || typeof modelId !== "string" || typeof mediaType !== "string") return fail("providerId, modelId, and mediaType are required strings.");
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return fail("settings must be a JSON object.");
  const provider = catalog.providers.find(item => item.id === providerId);
  if (!provider) return fail("Unknown provider.");
  const model = (provider.models || []).find(item => item.id === modelId);
  if (!model) return fail("Unknown model for the selected provider.");
  if (model.mediaType !== mediaType) return fail("mediaType does not match the selected model.");
  const definitions = model.settings || {};
  for (const key of Object.keys(settings)) if (!Object.hasOwn(definitions, key)) return fail(`Unsupported setting: ${key}.`);
  for (const [key, definition] of Object.entries(definitions)) {
    const value = Object.hasOwn(settings, key) ? settings[key] : definition.default;
    if (definition.type === "select" && !definition.options.includes(value)) return fail(`Invalid value for ${key}.`);
    if (definition.type === "number" && (typeof value !== "number" || !Number.isFinite(value) || value < definition.min || value > definition.max || (definition.integer && !Number.isInteger(value)))) return fail(`Invalid numeric value for ${key}; expected ${definition.min}–${definition.max}${definition.integer ? " as a whole number" : ""}.`);
  }
  return { ok: true, providerId, modelId, mediaType, settings: Object.fromEntries(Object.entries(definitions).map(([key, definition]) => [key, Object.hasOwn(settings, key) ? settings[key] : definition.default])) };
}
