import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import test from "node:test";
import { recoveryReceiptBytes } from "./gate.mjs";
import { runIsolatedSchemaMigration } from "./orchestrator.mjs";

const dsn = "postgresql://schema_fixture:schema_fixture@127.0.0.1:55471/schema_fixture";
assert.equal(process.env.SCHEMA_FIXTURE_DSN, dsn, "Only the reserved disposable PostgreSQL service is allowed");
const signatureKey = generateKeyPairSync("ed25519");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const now = Date.now();
const rows = [{ id: 1, email: "alpha@example.test" }, { id: 2, email: "beta@example.test" }];
const environment = "synthetic-ci";
const releaseSha = "a".repeat(40);
const columnShape = (schema) => `SELECT column_name || '|' || data_type || '|' || is_nullable FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'athletes' ORDER BY ordinal_position;`;
const rowQuery = "SELECT json_agg(athletes ORDER BY id)::text FROM schema_fixture.athletes;";

function sql(text, vars = {}) {
  const variableArgs = Object.entries(vars).flatMap(([key, value]) => ["-v", key + "=" + value]);
  return new Promise((resolve, reject) => {
    const child = spawn("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", ...variableArgs, "--dbname", dsn], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8").on("data", (value) => { stdout += value; });
    child.stderr.setEncoding("utf8").on("data", (value) => { stderr += value; });
    child.once("error", reject);
    child.stdin.on("error", reject);
    child.once("close", (code) => code === 0 ? resolve(stdout.trim()) : reject(new Error("Disposable SQL failed: " + stderr.trim())));
    child.stdin.end(text);
  });
}

const claim = async (binding, recovery) => (await sql(
  "INSERT INTO schema_guard.claims (environment, deployment_id, release_sha, backup_digest) VALUES (:'env', :'id', :'release', :'digest') ON CONFLICT (environment, deployment_id) DO NOTHING RETURNING 'claimed';",
  { env: binding.environment, id: binding.deploymentId, release: binding.releaseSha, digest: recovery.backupSha256 },
)) === "claimed";

function makeEnvelope(binding, proof, patch = {}) {
  const receipt = {
    version: 1, ...binding, ...proof,
    confirmed: true, confirmedAt: now - 1000, expiresAt: now + 60_000,
    ...patch,
  };
  return { receipt, signature: sign(null, recoveryReceiptBytes(receipt), signatureKey.privateKey).toString("base64url") };
}

test("guard a real disposable PostgreSQL migration and consume attempts atomically", async (suite) => {
  await sql(`
    CREATE SCHEMA schema_fixture;
    CREATE SCHEMA schema_rehearsal;
    CREATE SCHEMA schema_guard;
    CREATE TABLE schema_fixture.athletes (id integer PRIMARY KEY, email text NOT NULL UNIQUE);
    CREATE TABLE schema_rehearsal.athletes (LIKE schema_fixture.athletes INCLUDING ALL);
    CREATE TABLE schema_guard.claims (
      environment text NOT NULL, deployment_id text NOT NULL, release_sha text NOT NULL,
      backup_digest text NOT NULL, PRIMARY KEY (environment, deployment_id)
    );
    INSERT INTO schema_fixture.athletes VALUES (1,'alpha@example.test'), (2,'beta@example.test');
  `);
  const schemaBefore = await sql(columnShape("schema_fixture"));
  const baseline = JSON.parse(await sql(rowQuery));
  assert.deepEqual(baseline, rows);
  const expected = (deploymentId) => ({
    environment, releaseSha, deploymentId,
    schemaBeforeSha256: hash(schemaBefore),
    schemaAfterSha256: hash(schemaBefore + "\nconsent|boolean|NO"),
  });

  // Rehearse this exact fixture snapshot in a separate empty SQL table before
  // signing; key and signed proof are generated in process and never persist.
  const snapshot = Buffer.from(JSON.stringify(baseline), "utf8");
  const key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(snapshot), cipher.final()]);
  const tag = cipher.getAuthTag();
  const digest = hash(Buffer.concat([iv, tag, encrypted]));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decoded = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  await sql("INSERT INTO schema_rehearsal.athletes SELECT * FROM json_populate_recordset(NULL::schema_rehearsal.athletes, :'data'::json);", { data: decoded });
  assert.deepEqual(JSON.parse(await sql("SELECT json_agg(athletes ORDER BY id)::text FROM schema_rehearsal.athletes;")), rows);
  const proof = {
    backupId: "synthetic-encrypted-copy", backupSha256: digest, encrypted: true, snapshotCreatedAt: now - 3000,
    restoreId: "synthetic-rehearsal", restoredBackupSha256: digest, restoreVerifiedAt: now - 2000,
  };
  const options = (binding, envelope) => ({ expected: binding, envelope, now, trustedPublicKey: signatureKey.publicKey, claimAttempt: claim });
  const migrate = () => sql("ALTER TABLE schema_fixture.athletes ADD COLUMN consent boolean NOT NULL DEFAULT false;");
  const myAttempt = expected("synthetic-attempt-01");

  await suite.test("denied paths do not claim, change schema, or touch rows", async () => {
    await assert.rejects(runIsolatedSchemaMigration({ ...options(myAttempt, undefined), migrate }), { code: "missing-or-malformed-receipt" });
    await assert.rejects(runIsolatedSchemaMigration({
      ...options(myAttempt, makeEnvelope({ ...myAttempt, environment: "other-ci" }, proof)), migrate,
    }), { code: "release-environment-or-attempt-mismatch" });
    await assert.rejects(runIsolatedSchemaMigration({
      ...options(myAttempt, makeEnvelope(myAttempt, proof, { confirmed: false })), migrate,
    }), { code: "backup-or-restore-not-confirmed" });
    await assert.rejects(runIsolatedSchemaMigration({
      ...options(myAttempt, makeEnvelope(myAttempt, proof)), claimAttempt: () => { throw new Error("unavailable claim store"); }, migrate,
    }), { code: "cannot-confirm-durable-attempt-claim" });
    assert.equal(await sql("SELECT count(*) FROM schema_guard.claims;"), "0");
    assert.equal(await sql(columnShape("schema_fixture")), schemaBefore);
    assert.deepEqual(JSON.parse(await sql(rowQuery)), rows);
  });

  await suite.test("failed DDL transaction preserves rows, consumes its attempt, and cannot be replayed", async () => {
    const receipt = makeEnvelope(myAttempt, proof);
    await assert.rejects(runIsolatedSchemaMigration({
      ...options(myAttempt, receipt),
      migrate: () => sql(`
        BEGIN;
        ALTER TABLE schema_fixture.athletes ADD COLUMN consent boolean NOT NULL DEFAULT false;
        INSERT INTO schema_fixture.athletes VALUES (3, 'alpha@example.test', false);
        COMMIT;
      `),
    }), /duplicate key/);
    assert.equal(await sql("SELECT count(*) FROM schema_guard.claims;"), "1");
    assert.equal(await sql(columnShape("schema_fixture")), schemaBefore);
    assert.deepEqual(JSON.parse(await sql(rowQuery)), rows);
    await assert.rejects(runIsolatedSchemaMigration({ ...options(myAttempt, receipt), migrate }), { code: "attempt-already-consumed" });
    assert.equal(await sql(columnShape("schema_fixture")), schemaBefore);
  });

  await suite.test("concurrent approved requests have one winner; real DDL preserves original data", async () => {
    const nextAttempt = expected("synthetic-attempt-02");
    const recovered = makeEnvelope(nextAttempt, proof);
    let invocations = 0;
    const launch = () => runIsolatedSchemaMigration({
      ...options(nextAttempt, recovered),
      migrate: ({ recovery }) => {
        assert.equal(recovery.backupSha256, digest);
        invocations += 1;
        return migrate();
      },
    });
    const outcomes = await Promise.allSettled([launch(), launch()]);
    assert.equal(invocations, 1);
    assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
    assert.equal(outcomes.find((outcome) => outcome.status === "rejected").reason.code, "attempt-already-consumed");
    assert.equal(await sql("SELECT count(*) FROM schema_guard.claims;"), "2");
    assert.equal(hash(await sql(columnShape("schema_fixture"))), nextAttempt.schemaAfterSha256);
    assert.deepEqual(JSON.parse(await sql(rowQuery)), rows.map((row) => ({ ...row, consent: false })));
  });
});
