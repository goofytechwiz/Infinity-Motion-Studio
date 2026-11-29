import test from "node:test";
import assert from "node:assert/strict";
import { createGenerationOutboxWorker } from "../workers/generation-outbox-worker.mjs";

const event = {
  id: "11111111-1111-4111-8111-111111111111",
  job_id: "22222222-2222-4222-8222-222222222222",
  event_type: "submit_generation",
  payload: { jobId: "22222222-2222-4222-8222-222222222222" },
  attempts: 1,
  lease_token: "33333333-3333-4333-8333-333333333333"
};
function fakeStore(events = [event]) {
  const calls = [];
  return {
    calls,
    store: {
      async claimBatch(args) { calls.push(["claim", args]); return events; },
      async markDelivered(args) { calls.push(["delivered", args]); },
      async scheduleRetry(args) {
        calls.push(["retry", args]);
        const attempts = Number(events[0]?.attempts) || 1;
        return { status: attempts >= args.maxAttempts ? "failed" : "pending", attempts };
      },
      async markNeedsReview(args) { calls.push(["manual_review", args]); return { status: "manual_review", jobId: event.job_id }; }
    }
  };
}

test("passes stable job id as idempotency key and acknowledges successful handling", async () => {
  const { store, calls } = fakeStore();
  let received;
  const worker = createGenerationOutboxWorker({ store, handleEvent: async event => { received = event; } });
  const result = await worker.runOnce();
  assert.equal(received.idempotencyKey, event.job_id);
  assert.equal(result.results[0].status, "delivered");
  assert.equal(calls[1][0], "delivered");
});

test("retries only failures explicitly declared safe to retry", async () => {
  const { store, calls } = fakeStore();
  const worker = createGenerationOutboxWorker({
    store,
    handleEvent: async () => { throw Object.assign(new Error("temporary pre-submit issue"), { retryable: true }); },
    baseDelaySeconds: 10
  });
  const result = await worker.runOnce();
  assert.equal(result.results[0].status, "pending");
  assert.equal(calls[1][1].delaySeconds, 10);
  assert.equal(calls[1][1].error.message, "temporary pre-submit issue");
});

test("parks ambiguous failures for manual review instead of resubmitting", async () => {
  const { store, calls } = fakeStore();
  const worker = createGenerationOutboxWorker({
    store,
    handleEvent: async () => { throw new Error("provider timed out after request transmission"); }
  });
  const result = await worker.runOnce();
  assert.equal(result.results[0].status, "manual_review");
  assert.equal(calls[1][0], "manual_review");
});

test("marks malformed events permanently failed without dispatch", async () => {
  const bad = { ...event, payload: { jobId: "different" } };
  const { store, calls } = fakeStore([bad]);
  let dispatched = false;
  const worker = createGenerationOutboxWorker({ store, handleEvent: async () => { dispatched = true; } });
  const result = await worker.runOnce();
  assert.equal(dispatched, false);
  assert.equal(result.results[0].status, "failed");
  assert.match(calls[1][1].error, /Permanent/);
});

test("reports lost lease instead of falsely acknowledging work", async () => {
  const { store } = fakeStore();
  store.markDelivered = async () => { throw new Error("lease lost"); };
  store.markNeedsReview = async () => { throw new Error("lease lost"); };
  const worker = createGenerationOutboxWorker({ store, handleEvent: async () => {} });
  const result = await worker.runOnce();
  assert.equal(result.results[0].status, "lease_lost");
});
