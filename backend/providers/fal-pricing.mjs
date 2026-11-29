// Read-only fal Platform API pricing adapter. Never submits inference requests.
const PRICING_URL = "https://api.fal.ai/v1/models/pricing";
const IMAGE_DIMENSIONS = {
  square: [1024, 1024],
  portrait_4_3: [768, 1024],
  portrait_16_9: [576, 1024],
  landscape_4_3: [1024, 768],
  landscape_16_9: [1024, 576]
};

export async function fetchFalUnitPrice(endpointId, apiKey, fetchImpl = fetch) {
  if (!apiKey) throw Object.assign(new Error("FAL_KEY is not configured on the server."), { status: 503 });
  if (typeof endpointId !== "string" || !endpointId.trim()) throw Object.assign(new Error("A valid model endpoint is required."), { status: 400 });
  const url = new URL(PRICING_URL);
  url.searchParams.set("endpoint_id", endpointId);
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: { Authorization: `Key ${apiKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw Object.assign(new Error("Live provider pricing could not be reached. No quote was issued."), { status: 503 });
  }
  if (!response.ok) throw Object.assign(new Error("Live provider pricing is unavailable for this model. No quote was issued."), { status: 503 });
  let data;
  try { data = await response.json(); } catch {
    throw Object.assign(new Error("Provider returned an unreadable pricing response. No quote was issued."), { status: 503 });
  }
  const match = Array.isArray(data.prices) ? data.prices.find(item => item.endpoint_id === endpointId) : null;
  if (!match || typeof match.unit_price !== "number" || !Number.isFinite(match.unit_price) || match.unit_price <= 0 || typeof match.unit !== "string" || match.currency !== "USD") {
    throw Object.assign(new Error("Provider pricing response was incomplete or unsupported. No quote was issued."), { status: 503 });
  }
  return { endpointId, unitPrice: match.unit_price, unit: match.unit, currency: match.currency };
}

export function calculateFalQuote(validation, pricing, now = Date.now()) {
  let quantity;
  let quantityUnit;
  if (pricing.unit === "image") {
    if (validation.mediaType !== "image") throw Object.assign(new Error("Pricing unit does not match the selected media type."), { status: 422 });
    quantity = validation.settings.outputs;
    quantityUnit = "image";
  } else if (pricing.unit === "second" || pricing.unit === "video_second") {
    if (validation.mediaType !== "video") throw Object.assign(new Error("Pricing unit does not match the selected media type."), { status: 422 });
    quantity = validation.settings.durationSeconds;
    quantityUnit = "second";
  } else if (pricing.unit === "megapixel") {
    if (validation.mediaType !== "image") throw Object.assign(new Error("Pricing unit does not match the selected media type."), { status: 422 });
    const dimensions = IMAGE_DIMENSIONS[validation.settings.imageSize];
    if (!dimensions) throw Object.assign(new Error("Image dimensions are not known for this setting. No quote was issued."), { status: 422 });
    quantity = (dimensions[0] * dimensions[1] / 1_000_000) * validation.settings.outputs;
    quantityUnit = "megapixel";
  } else {
    throw Object.assign(new Error(`Unsupported provider billing unit: ${pricing.unit}. No quote was issued.`), { status: 422 });
  }
  const amount = Number((pricing.unitPrice * quantity).toFixed(6));
  if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error("Unable to calculate a valid quote."), { status: 503 });
  return {
    amount,
    currency: "USD",
    unitPrice: pricing.unitPrice,
    billingUnit: pricing.unit,
    quantity,
    quantityUnit,
    source: "fal Platform Pricing API",
    retrievedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 5 * 60_000).toISOString()
  };
}
