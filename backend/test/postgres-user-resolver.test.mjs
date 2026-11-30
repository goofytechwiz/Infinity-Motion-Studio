import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresUserResolver } from "../auth/postgres-user-resolver.mjs";

const id = "11111111-1111-4111-8111-111111111111";

test("looks up only the verified issuer/subject pair with parameterized SQL", async () => {
  let call;
  const resolveUser = createPostgresUserResolver({
    query: async (...args) => { call = args; return { rows: [{ id }] }; }
  });
  assert.deepEqual(await resolveUser({ issuer: "https://identity.example", subject: "subject-123" }), { id });
  assert.deepEqual(call, [
    "SELECT id FROM app_users WHERE identity_issuer = $1 AND identity_subject = $2 LIMIT 1",
    ["https://identity.example", "subject-123"]
  ]);
});

test("does not provision an unknown identity implicitly", async () => {
  let sql;
  const resolveUser = createPostgresUserResolver({
    query: async statement => { sql = statement; return { rows: [] }; }
  });
  assert.equal(await resolveUser({ issuer: "https://identity.example", subject: "unknown" }), null);
  assert.match(sql, /^SELECT /);
  assert.doesNotMatch(sql, /INSERT|UPDATE|DELETE/i);
});

test("rejects malformed identity values before database access", async () => {
  let called = false;
  const resolveUser = createPostgresUserResolver({
    query: async () => { called = true; return { rows: [] }; }
  });
  for (const identity of [undefined, {}, { issuer: "", subject: "x" }, { issuer: "https://id", subject: " padded " }, { issuer: "x".repeat(513), subject: "y" }]) {
    await assert.rejects(() => resolveUser(identity), TypeError);
  }
  assert.equal(called, false);
});

test("requires a database query function", () => {
  assert.throws(() => createPostgresUserResolver({}), TypeError);
});
