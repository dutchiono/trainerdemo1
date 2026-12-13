import { createPublicKey, verify } from "node:crypto";

export const maxReceiptLifetimeMs = 2 * 60 * 60 * 1000;
const bindingKeys = ["environment", "releaseSha", "deploymentId", "schemaBeforeSha256", "schemaAfterSha256"];
const keys = [
  "version", ...bindingKeys, "backupId", "backupSha256", "encrypted",
  "snapshotCreatedAt", "restoreId", "restoredBackupSha256", "restoreVerifiedAt",
  "confirmed", "confirmedAt", "expiresAt",
];
const sha256 = /^[a-f0-9]{64}$/;
const identifier = /^[A-Za-z0-9_-]{8,120}$/;

export class RecoveryGateError extends Error {
  constructor(code) {
    super("Schema change blocked: " + code);
    this.name = "RecoveryGateError";
    this.code = code;
  }
}
const block = (code) => { throw new RecoveryGateError(code); };

function sameKeys(value, expected) {
  return value != null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function validBinding(value) {
  return typeof value?.environment === "string" && /^[a-z][a-z0-9-]{1,39}$/.test(value.environment) &&
    typeof value.releaseSha === "string" && /^[a-f0-9]{40}$/.test(value.releaseSha) &&
    typeof value.deploymentId === "string" && identifier.test(value.deploymentId) &&
    typeof value.schemaBeforeSha256 === "string" && sha256.test(value.schemaBeforeSha256) &&
    typeof value.schemaAfterSha256 === "string" && sha256.test(value.schemaAfterSha256) &&
    value.schemaBeforeSha256 !== value.schemaAfterSha256;
}

export function recoveryReceiptBytes(receipt) {
  if (!sameKeys(receipt, keys)) block("invalid-receipt-shape");
  // Explicit deterministic encoding. Untrusted extra fields are rejected, not ignored.
  return Buffer.from(JSON.stringify(keys.map((key) => receipt[key])), "utf8");
}

export function assertConfirmedRecovery(expected, envelope, trustedPublicKey, now = Date.now()) {
  if (!sameKeys(expected, bindingKeys) || !validBinding(expected) || !Number.isSafeInteger(now) || now < 0) block("invalid-release-context");
  if (!sameKeys(envelope, ["receipt", "signature"])) block("missing-or-malformed-receipt");
  const { receipt, signature } = envelope;
  const bytes = recoveryReceiptBytes(receipt);
  if (receipt.version !== 1 || !validBinding(receipt)) block("invalid-receipt-shape");
  if (!bindingKeys.every((key) => expected[key] === receipt[key])) block("release-environment-or-attempt-mismatch");
  let publicKey;
  try { publicKey = trustedPublicKey?.type === "public" ? trustedPublicKey : createPublicKey(trustedPublicKey); } catch { block("missing-or-invalid-verifier-key"); }
  if (publicKey?.asymmetricKeyType !== "ed25519") block("invalid-verifier-key-algorithm");
  if (typeof signature !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(signature)) block("invalid-signature");
  const signatureBytes = Buffer.from(signature, "base64url");
  if (signatureBytes.toString("base64url") !== signature || !verify(null, bytes, publicKey, signatureBytes)) block("invalid-signature");
  if (receipt.encrypted !== true || receipt.confirmed !== true) block("backup-or-restore-not-confirmed");
  if (typeof receipt.backupId !== "string" || !identifier.test(receipt.backupId) ||
    typeof receipt.restoreId !== "string" || !identifier.test(receipt.restoreId) ||
    typeof receipt.backupSha256 !== "string" || !sha256.test(receipt.backupSha256) ||
    receipt.restoredBackupSha256 !== receipt.backupSha256) block("restore-does-not-confirm-this-backup");
  const { snapshotCreatedAt, restoreVerifiedAt, confirmedAt, expiresAt } = receipt;
  if (![snapshotCreatedAt, restoreVerifiedAt, confirmedAt, expiresAt].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    snapshotCreatedAt > restoreVerifiedAt || restoreVerifiedAt > confirmedAt || confirmedAt > now ||
    expiresAt <= now || expiresAt - snapshotCreatedAt > maxReceiptLifetimeMs) block("not-fresh-predeploy-recovery");
  return Object.freeze({ backupId: receipt.backupId, backupSha256: receipt.backupSha256, restoreId: receipt.restoreId, confirmedAt });
}

export async function runGuardedSchemaChange({ expected, envelope, trustedPublicKey, now }, apply) {
  const recovery = assertConfirmedRecovery(expected, envelope, trustedPublicKey, now);
  if (typeof apply !== "function") block("missing-migration-callback");
  return apply(recovery);
}
