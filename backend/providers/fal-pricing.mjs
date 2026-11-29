// Read-only fal Platform API pricing adapter. Never submits inference requests.
const PRICING_URL = "https://api.fal.ai/v1/models/pricing";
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
  } else if (pricing.unit === "second" || pricing.unit === "seconds" || pricing.unit === "video_second") {
    if (validation.mediaType !== "video") throw Object.assign(new Error("Pricing unit does not match the selected media type."), { status: 422 });
    const requestedSeconds = validation.settings.durationSeconds;
    const durationBufferSeconds = validation.modelId === "minimax/h3-max-turbo/text-to-video" ? 0.7 : 0;
    quantity = requestedSeconds + durationBufferSeconds;
    quantityUnit = "second";
  } else if (pricing.unit === "megapixels" || pricing.unit === "megapixel") {
    throw Object.assign(new Error("This model bills by megapixels, but exact output dimensions are not yet available from the selected settings. No quote was issued."), { status: 422 });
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
    ...(validation.mediaType === "video" ? { requestedQuantity: validation.settings.durationSeconds, durationBufferSeconds: validation.modelId === "minimax/h3-max-turbo/text-to-video" ? 0.7 : 0 } : {}),
    source: "fal Platform Pricing API",
    retrievedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 5 * 60_000).toISOString()
  };
}
