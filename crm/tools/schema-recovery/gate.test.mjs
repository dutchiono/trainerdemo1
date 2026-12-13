import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { assertConfirmedRecovery, maxReceiptLifetimeMs, recoveryReceiptBytes, runGuardedSchemaChange } from "./gate.mjs";

const trusted = generateKeyPairSync("ed25519");
const untrusted = generateKeyPairSync("ed25519");
const now = 1_800_000_000_000;
const expected = { environment: "synthetic-qa", releaseSha: "a".repeat(40), deploymentId: "fixture-attempt-01", schemaBeforeSha256: "b".repeat(64), schemaAfterSha256: "c".repeat(64) };
const backupSha256 = "d".repeat(64);
const valid = {
  version: 1, ...expected, backupId: "fixture-backup-01", backupSha256, encrypted: true,
  snapshotCreatedAt: now - 90000, restoreId: "fixture-restore-01", restoredBackupSha256: backupSha256,
  restoreVerifiedAt: now - 60000, confirmed: true, confirmedAt: now - 30000, expiresAt: now + 60000,
};
const envelope = (patch = {}, key = trusted.privateKey) => {
  const receipt = { ...valid, ...patch };
  return { receipt, signature: sign(null, recoveryReceiptBytes(receipt), key).toString("base64url") };
};
const args = (receipt) => ({ expected, envelope: receipt, trustedPublicKey: trusted.publicKey, now });
async function blocked(receipt, code, override = {}) {
  let called = 0;
  await assert.rejects(runGuardedSchemaChange({ ...args(receipt), ...override }, () => { called += 1; }), { code });
  assert.equal(called, 0, "the real boundary would not invoke a migrator");
}

test("fail closed with no, malformed, or unconfirmed signed receipt", async () => {
  await blocked(undefined, "missing-or-malformed-receipt");
  await blocked({ receipt: valid, signature: "bad" }, "invalid-signature");
  await blocked(envelope({ confirmed: false }), "backup-or-restore-not-confirmed");
  await blocked(envelope({ encrypted: false }), "backup-or-restore-not-confirmed");
  await blocked(envelope({ restoredBackupSha256: "f".repeat(64) }), "restore-does-not-confirm-this-backup");
  await blocked(envelope({ restoreId: "" }), "restore-does-not-confirm-this-backup");
});

test("reject other environment, commit, deployment attempt, or schema digests", async () => {
  for (const patch of [
    { environment: "synthetic-other" }, { releaseSha: "e".repeat(40) }, { deploymentId: "fixture-attempt-02" },
    { schemaBeforeSha256: "f".repeat(64) }, { schemaAfterSha256: "e".repeat(64) },
  ]) await blocked(envelope(patch), "release-environment-or-attempt-mismatch");
  await blocked(envelope(), "invalid-release-context", { expected: { ...expected, schemaAfterSha256: expected.schemaBeforeSha256 } });
});

test("reject forged, altered, missing-key, expired, future, or misordered attestations", async () => {
  await blocked(envelope({}, untrusted.privateKey), "invalid-signature");
  const altered = envelope();
  altered.receipt.backupId = "other-backup-01";
  await blocked(altered, "invalid-signature");
  await blocked(envelope(), "missing-or-invalid-verifier-key", { trustedPublicKey: undefined });
  for (const patch of [
    { expiresAt: now }, { confirmedAt: now + 1 }, { restoreVerifiedAt: now - 100000 },
    { expiresAt: valid.snapshotCreatedAt + maxReceiptLifetimeMs + 1 },
  ]) await blocked(envelope(patch), "not-fresh-predeploy-recovery");
});

test("a synthetic failed migration can restore the exact confirmed snapshot; a new attempt needs a fresh binding", async () => {
  const snapshot = { count: 2, layout: "before" };
  const database = { ...snapshot };
  const recovery = assertConfirmedRecovery(expected, envelope(), trusted.publicKey, now);
  assert.deepEqual(recovery, { backupId: valid.backupId, backupSha256, restoreId: valid.restoreId, confirmedAt: valid.confirmedAt });
  await assert.rejects(runGuardedSchemaChange(args(envelope()), (r) => {
    assert.equal(r.backupSha256, backupSha256);
    database.layout = "partially migrated";
    throw new Error("synthetic migration failed");
  }), /synthetic migration failed/);
  assert.notDeepEqual(database, snapshot, "a receipt is not itself a rollback");
  Object.assign(database, snapshot);
  assert.deepEqual(database, snapshot);
  const nextExpected = { ...expected, deploymentId: "fixture-attempt-02" };
  await blocked(envelope(), "release-environment-or-attempt-mismatch", { expected: nextExpected });
  await runGuardedSchemaChange({ ...args(envelope({ deploymentId: nextExpected.deploymentId })), expected: nextExpected }, () => {
    database.layout = "after";
  });
  assert.deepEqual(database, { count: 2, layout: "after" });
});
