import test from "node:test";
import assert from "node:assert/strict";
import { buildFalModelInput, submitFalJob } from "../providers/fal-jobs.mjs";

const videoValidation = {
  providerId: "fal",
  modelId: "minimax/h3-max-turbo/text-to-video",
  mediaType: "video",
  settings: { durationSeconds: 5, resolution: "768P", aspectRatio: "16:9" }
};

test("builds provider-native MiniMax input from validated studio settings", () => {
  const input = buildFalModelInput(videoValidation, "  A cinematic forest at dawn.  ");
  assert.deepEqual(input, {
    prompt: "A cinematic forest at dawn.",
    duration: 5,
    resolution: "768P",
    aspect_ratio: "16:9",
    prompt_expansion_mode: "balanced",
    enable_safety_checker: true
  });
});

test("requires explicit confirmation and server-side credentials before network access", async () => {
  let called = false;
  await assert.rejects(() => submitFalJob({ validation: videoValidation, prompt: "test", apiKey: "secret", confirmed: false, fetchImpl: async () => { called = true; } }), /Explicit user confirmation/);
  await assert.rejects(() => submitFalJob({ validation: videoValidation, prompt: "test", apiKey: "", confirmed: true, fetchImpl: async () => { called = true; } }), /FAL_KEY is not configured/);
  assert.equal(called, false);
});

test("submits to the exact fal queue path with a server-side authorization header", async () => {
  let request;
  const result = await submitFalJob({
    validation: videoValidation,
    prompt: "A cinematic forest at dawn.",
    apiKey: "server-only-secret",
    confirmed: true,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        json: async () => ({
          status: "IN_QUEUE",
          request_id: "request-123",
          status_url: "https://queue.fal.run/minimax/h3-max-turbo/requests/request-123/status",
          response_url: "https://queue.fal.run/minimax/h3-max-turbo/requests/request-123",
          cancel_url: "https://queue.fal.run/minimax/h3-max-turbo/requests/request-123/cancel"
        })
      };
    }
  });
  assert.equal(request.url, "https://queue.fal.run/minimax/h3-max-turbo/text-to-video");
  assert.equal(request.options.headers.Authorization, "Key server-only-secret");
  assert.equal(JSON.parse(request.options.body).duration, 5);
  assert.equal(result.requestId, "request-123");
  assert.equal(result.status, "IN_QUEUE");
});

test("rejects unsupported models, missing prompts, and unsafe provider URLs", async () => {
  assert.throws(() => buildFalModelInput({ ...videoValidation, modelId: "unknown/model/path" }, "test"), /Unsupported fal model/);
  assert.throws(() => buildFalModelInput(videoValidation, "  "), /non-empty prompt/);
  await assert.rejects(() => submitFalJob({
    validation: videoValidation,
    prompt: "test",
    apiKey: "secret",
    confirmed: true,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        request_id: "request-123",
        status_url: "https://evil.example/status",
        response_url: "https://queue.fal.run/result",
        cancel_url: "https://queue.fal.run/cancel"
      })
    })
  }), /incomplete or contained unsafe URLs/);
});
