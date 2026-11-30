import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresAccountProvisioner } from "../auth/postgres-account-provisioner.mjs";

const issuer = "https://identity.example";
const subject = "verified-subject-42";
const newId = "11111111-1111-4111-8111-111111111111";
const existingId = "22222222-2222-4222-8222-222222222222";

test("atomically provisions a new account from a verified issuer/subject pair", async () => {
  let statements = [];
  const provision = createPostgresAccountProvisioner({
    makeId: () => newId,
    transaction: async work => work({
      query: async (sql, params) => {
        statements.push({ sql, params });
        return { rows: [{ id: newId }] };
      }
    })
  });
  assert.deepEqual(await provision({ issuer, subject }), { id: newId, created: true });
  assert.equal(statements.length, 1);
  assert.match(statements[0].sql, /^INSERT INTO app_users/);
  assert.match(statements[0].sql, /ON CONFLICT \(identity_issuer, identity_subject\) DO NOTHING/);
  assert.deepEqual(statements[0].params, [newId, issuer, subject]);
});

test("returns the existing account on repeat sign-in without creating a duplicate", async () => {
  let count = 0;
  const provision = createPostgresAccountProvisioner({
    makeId: () => newId,
    transaction: async work => work({
      query: async () => {
        count += 1;
        return count === 1 ? { rows: [] } : { rows: [{ id: existingId }] };
      }
    })
  });
  assert.deepEqual(await provision({ issuer, subject }), { id: existingId, created: false });
  assert.equal(count, 2);
});

test("uses a new database transaction for every provisioning attempt", async () => {
  let transactions = 0;
  const provision = createPostgresAccountProvisioner({
    makeId: () => newId,
    transaction: async work => { transactions += 1; return work({ query: async () => ({ rows: [{ id: newId }] }) }); }
  });
  await provision({ issuer, subject });
  await provision({ issuer, subject });
  assert.equal(transactions, 2);
});

test("rejects unverified or malformed identity inputs before opening a transaction", async () => {
  let opened = false;
  const provision = createPostgresAccountProvisioner({
    transaction: async work => { opened = true; return work({ query: async () => ({ rows: [] }) }); }
  });
  for (const identity of [undefined, {}, { issuer: "", subject }, { issuer, subject: " padded " }, { issuer: "x".repeat(513), subject }]) {
    await assert.rejects(() => provision(identity), TypeError);
  }
  assert.equal(opened, false);
});

test("requires a trusted transaction callback", () => {
  assert.throws(() => createPostgresAccountProvisioner({}), TypeError);
});
