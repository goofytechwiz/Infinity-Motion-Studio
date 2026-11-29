// fal queue adapter. This module submits billable jobs only when explicitly called.
const ENDPOINTS = new Set([
  "fal-ai/flux/schnell",
  "minimax/h3-max-turbo/text-to-video"
]);

export function buildFalModelInput(validation, prompt) {
  if (!validation || validation.providerId !== "fal" || !ENDPOINTS.has(validation.modelId)) {
    throw Object.assign(new Error("Unsupported fal model for job submission."), { status: 400 });
  }
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 50000) {
    throw Object.assign(new Error("A non-empty prompt of at most 50,000 characters is required."), { status: 400 });
  }
  if (validation.modelId === "fal-ai/flux/schnell") {
    return {
      prompt: prompt.trim(),
      image_size: validation.settings.imageSize,
      num_images: validation.settings.outputs,
      enable_safety_checker: true
    };
  }
  return {
    prompt: prompt.trim(),
    duration: validation.settings.durationSeconds,
    resolution: validation.settings.resolution,
    aspect_ratio: validation.settings.aspectRatio,
    prompt_expansion_mode: "balanced",
    enable_safety_checker: true
  };
}

export async function submitFalJob({ validation, prompt, apiKey, confirmed, fetchImpl = fetch }) {
  if (confirmed !== true) throw Object.assign(new Error("Explicit user confirmation is required before a billable job."), { status: 400 });
  if (!apiKey) throw Object.assign(new Error("FAL_KEY is not configured on the server."), { status: 503 });
  const input = buildFalModelInput(validation, prompt);
  const parts = validation.modelId.split("/");
  if (parts.length < 3 || parts.some(part => !/^[a-zA-Z0-9_-]+$/.test(part))) {
    throw Object.assign(new Error("Invalid model endpoint path."), { status: 400 });
  }
  const url = "https://queue.fal.run/" + parts.map(encodeURIComponent).join("/");
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Key ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Object.assign(new Error("The provider queue could not be reached. Check job history before retrying."), { status: 503 });
  }
  if (!response.ok) throw Object.assign(new Error("The provider rejected the job request. No job receipt was returned."), { status: response.status >= 400 && response.status < 500 ? 422 : 503 });
  let data;
  try { data = await response.json(); } catch {
    throw Object.assign(new Error("The provider returned an unreadable job receipt. Check job history before retrying."), { status: 503 });
  }
  const safeQueueUrl = value => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && parsed.hostname === "queue.fal.run" ? parsed.toString() : null;
    } catch { return null; }
  };
  const statusUrl = safeQueueUrl(data.status_url);
  const resultUrl = safeQueueUrl(data.response_url);
  const cancelUrl = safeQueueUrl(data.cancel_url);
  if (typeof data.request_id !== "string" || !data.request_id || !statusUrl || !resultUrl || !cancelUrl) {
    throw Object.assign(new Error("Provider job receipt was incomplete or contained unsafe URLs. Check provider history before retrying."), { status: 503 });
  }
  return { provider: "fal", requestId: data.request_id, status: data.status || "IN_QUEUE", statusUrl, resultUrl, cancelUrl };
}

export async function getFalJobStatus({ statusUrl, resultUrl, apiKey, fetchImpl = fetch }) {
  if (!apiKey) throw Object.assign(new Error("FAL_KEY is not configured on the server."), { status: 503 });
  const safeQueueUrl = value => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && parsed.hostname === "queue.fal.run" ? parsed.toString() : null;
    } catch { return null; }
  };
  const safeStatusUrl = safeQueueUrl(statusUrl);
  const safeResultUrl = safeQueueUrl(resultUrl);
  if (!safeStatusUrl || !safeResultUrl) throw Object.assign(new Error("A valid fal queue status and result URL are required."), { status: 400 });
  let response;
  try {
    response = await fetchImpl(safeStatusUrl, { method: "GET", headers: { Authorization: `Key ${apiKey}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  } catch {
    throw Object.assign(new Error("The provider job status could not be reached."), { status: 503 });
  }
  if (!response.ok) throw Object.assign(new Error("The provider job status is unavailable."), { status: 503 });
  let state;
  try { state = await response.json(); } catch {
    throw Object.assign(new Error("The provider returned an unreadable job status."), { status: 503 });
  }
  if (!["IN_QUEUE", "IN_PROGRESS", "COMPLETED"].includes(state.status)) {
    throw Object.assign(new Error("The provider returned an unknown job status."), { status: 503 });
  }
  if (state.status !== "COMPLETED") return { status: state.status, queuePosition: Number.isInteger(state.queue_position) ? state.queue_position : null };
  let resultResponse;
  try {
    resultResponse = await fetchImpl(safeResultUrl, { method: "GET", headers: { Authorization: `Key ${apiKey}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  } catch {
    throw Object.assign(new Error("The completed provider result could not be reached."), { status: 503 });
  }
  if (!resultResponse.ok) throw Object.assign(new Error("The completed provider result is unavailable."), { status: 503 });
  let result;
  try { result = await resultResponse.json(); } catch {
    throw Object.assign(new Error("The provider returned an unreadable job result."), { status: 503 });
  }
  return { status: "COMPLETED", result };
}
