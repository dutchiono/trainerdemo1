export const optionalDataBlocked = "Optional coaching data is off. Only the athlete can enable it under You → Privacy.";
export function optionalCoachingDataEnabled(client: { optionalCoachingDataOptInAt?: Date | null } | null | undefined) {
  return client?.optionalCoachingDataOptInAt != null;
}

export function optionalWorkoutFields<T>(allowed: boolean, fields: T): T | Record<never, never> {
  return allowed ? fields : {};
}

// A writer and the settings update serialize on this athlete row. A write
// started after revocation cannot pass a stale consent check.
export async function lockOptionalCoachingData(
  tx: Pick<import("@/generated/prisma/client").Prisma.TransactionClient, "$queryRaw">,
  clientId: string,
) {
  const [row] = await tx.$queryRaw<{ optionalCoachingDataOptInAt: Date | null }[]>`
    SELECT "optionalCoachingDataOptInAt" FROM "Client" WHERE "id" = ${clientId} FOR UPDATE
  `;
  return optionalCoachingDataEnabled(row);
}

export function coreWorkoutSets(
  sets: readonly { set: number; load: string; reps: string; completed: boolean }[],
  previous: unknown,
) {
  const existing = new Map<number, string>();
  if (Array.isArray(previous)) for (const value of previous) {
    if (value && typeof value.set === "number" && typeof value.rpe === "string") existing.set(value.set, value.rpe);
  }
  return sets.map(({ set, load, reps, completed }) => {
    const rpe = existing.get(set);
    return { set, load, reps, completed, ...(rpe ? { rpe } : {}) };
  });
}
