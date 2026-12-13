import { RecoveryGateError, assertConfirmedRecovery } from "./gate.mjs";

// Integration boundary: validate first, claim durably in a separate transaction,
// then invoke the only configured migration callback. Never release a claim
// on migration failure: a new attempt requires independent recovery approval.
export async function runIsolatedSchemaMigration({
  expected, envelope, trustedPublicKey, now, claimAttempt, migrate,
}) {
  const binding = Object.freeze({ ...expected });
  const recovery = assertConfirmedRecovery(binding, envelope, trustedPublicKey, now);
  if (typeof claimAttempt !== "function" || typeof migrate !== "function") {
    throw new RecoveryGateError("unconfigured-migration-boundary");
  }
  let claimed;
  try {
    claimed = await claimAttempt(binding, recovery);
  } catch {
    throw new RecoveryGateError("cannot-confirm-durable-attempt-claim");
  }
  if (claimed !== true) throw new RecoveryGateError("attempt-already-consumed");
  return migrate(Object.freeze({ binding, recovery }));
}
