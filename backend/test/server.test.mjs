import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

test("HTTP quote and job routes remain fail-closed", async (t) => {
  const port = 18000 + (process.pid % 10000);
  const token = "integration-test-token";
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(port), INFINITY_API_TOKEN: token, FAL_KEY: "", ALLOWED_ORIGIN: "" },
    stdio: ["ignore", "ignore", "ignore"]
  });
  const base = `http://127.0.0.1:${port}`;
  t.after(() => child.kill("SIGTERM"));
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(base + "/health");
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(ready, true, "backend server did not become ready");

  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  const unauthorized = await fetch(base + "/v1/providers");
  assert.equal(unauthorized.status, 401);
  const blockedOrigin = await fetch(base + "/catalog", { headers: { Origin: "https://untrusted.example" } });
  assert.equal(blockedOrigin.status, 403);
  const wrongContentType = await fetch(base + "/v1/quote", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/plain" }, body: "{}"
  });
  assert.equal(wrongContentType.status, 415);
  const validQuote = await fetch(base + "/v1/quote", {
    method: "POST", headers,
    body: JSON.stringify({ providerId: "fal", modelId: "fal-ai/flux/schnell", mediaType: "image", settings: { outputs: 1 } })
  });
  const quoteBody = await validQuote.json();
  assert.equal(validQuote.headers.get("x-content-type-options"), "nosniff");
  assert.equal(validQuote.headers.get("x-frame-options"), "DENY");
  assert.equal(validQuote.status, 503);
  assert.equal(quoteBody.quoteIssued, false);
  assert.equal(quoteBody.requestValidated, true);
  assert.equal(quoteBody.generationEnabled, false);
  assert.equal("amount" in quoteBody, false);
  assert.equal("quoteId" in quoteBody, false);

  const invalidQuote = await fetch(base + "/v1/quote", {
    method: "POST", headers,
    body: JSON.stringify({ providerId: "fal", modelId: "fal-ai/flux/schnell", mediaType: "image", settings: { outputs: 99 } })
  });
  assert.equal(invalidQuote.status, 400);
  assert.equal((await invalidQuote.json()).quoteIssued, false);

  const job = await fetch(base + "/v1/jobs", {
    method: "POST", headers,
    body: JSON.stringify({ quoteId: "not-a-real-quote", confirmed: true })
  });
  assert.equal(job.status, 409);
  const jobBody = await job.json();
  assert.match(jobBody.error, /Quote not found or expired/);
  const unconfirmedJob = await fetch(base + "/v1/jobs", {
    method: "POST", headers,
    body: JSON.stringify({ quoteId: "some-id", confirmed: false })
  });
  assert.equal(unconfirmedJob.status, 400);
});
