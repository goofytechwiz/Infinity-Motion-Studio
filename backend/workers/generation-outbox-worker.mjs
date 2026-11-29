/**
 * Provider-neutral outbox runner. The injected handler must be idempotent
 * using event.job_id as its stable idempotency key, or reconcile an ambiguous
 * submission before returning/throwing. This module never calls a provider.
 */
export function createGenerationOutboxWorker({ store, handleEvent, maxAttempts = 8, baseDelaySeconds = 15, maxDelaySeconds = 3600 }) {
  if (!store || typeof store.claimBatch !== "function" || typeof store.markDelivered !== "function" || typeof store.scheduleRetry !== "function") {
    throw new TypeError("A compatible outbox store is required.");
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
          const permanent = error?.permanent === true;
          const attempts = Number(event.attempts) || 1;
          const delaySeconds = Math.min(maxDelaySeconds, baseDelaySeconds * (2 ** Math.min(attempts - 1, 16)));
          try {
            const scheduled = await store.scheduleRetry({
              outboxId: event.id,
              leaseToken: event.lease_token,
              error: permanent ? "Permanent event validation failure." : error,
              delaySeconds,
              maxAttempts: permanent ? attempts : maxAttempts
            });
            results.push({ outboxId: event.id, status: scheduled.status, attempts: scheduled.attempts });
          } catch (leaseError) {
            results.push({ outboxId: event.id, status: "lease_lost", error: leaseError.message });
          }
        }
      }
      return { claimed: events.length, results };
    }
  };
}
