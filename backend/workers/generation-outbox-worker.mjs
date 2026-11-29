/**
 * Provider-neutral outbox runner. Only errors explicitly marked retryable may
 * be retried. Ambiguous failures are parked for manual reconciliation so a
 * timed-out billable provider submission is never blindly sent twice.
 * This module never calls a provider.
 */
export function createGenerationOutboxWorker({ store, handleEvent, maxAttempts = 8, baseDelaySeconds = 15, maxDelaySeconds = 3600 }) {
  if (!store || typeof store.claimBatch !== "function" || typeof store.markDelivered !== "function" ||
      typeof store.scheduleRetry !== "function" || typeof store.markNeedsReview !== "function") {
    throw new TypeError("A compatible outbox store with manual-review support is required.");
  }
  if (typeof handleEvent !== "function") throw new TypeError("An explicit event handler is required.");
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 50) throw new TypeError("maxAttempts must be between 1 and 50.");

  return {
    async runOnce({ limit = 5, leaseSeconds = 90 } = {}) {
      const events = await store.claimBatch({ limit, leaseSeconds });
      const results = [];
      for (const event of events) {
        try {
          if (event.event_type !== "submit_generation" || !event.job_id || event.payload?.jobId !== event.job_id) {
            throw Object.assign(new Error("Outbox event payload is invalid."), { permanent: true });
          }
          await handleEvent({ ...event, idempotencyKey: event.job_id });
          await store.markDelivered({ outboxId: event.id, leaseToken: event.lease_token });
          results.push({ outboxId: event.id, status: "delivered" });
        } catch (error) {
          const attempts = Number(event.attempts) || 1;
          try {
            if (error?.permanent === true) {
              const scheduled = await store.scheduleRetry({
                outboxId: event.id, leaseToken: event.lease_token,
                error: "Permanent event validation failure.", delaySeconds: 1, maxAttempts: attempts
              });
              results.push({ outboxId: event.id, status: scheduled.status, attempts: scheduled.attempts });
            } else if (error?.retryable === true) {
              const delaySeconds = Math.min(maxDelaySeconds, baseDelaySeconds * (2 ** Math.min(attempts - 1, 16)));
              const scheduled = await store.scheduleRetry({
                outboxId: event.id, leaseToken: event.lease_token, error,
                delaySeconds, maxAttempts
              });
              results.push({ outboxId: event.id, status: scheduled.status, attempts: scheduled.attempts });
            } else {
              const parked = await store.markNeedsReview({
                outboxId: event.id, leaseToken: event.lease_token,
                error: error || "Unclassified worker failure; submission state is unknown."
              });
              results.push({ outboxId: event.id, status: parked.status });
            }
          } catch (leaseError) {
            results.push({ outboxId: event.id, status: "lease_lost", error: leaseError.message });
          }
        }
      }
      return { claimed: events.length, results };
    }
  };
}
