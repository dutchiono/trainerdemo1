import "server-only";
import { prisma } from "@/lib/prisma";
import { testAthleteCreated } from "@/lib/test-athlete-access";

/** Include archived profiles deliberately. Only exact same-org synthetic creation provenance qualifies. */
export async function markedTestAthleteIds(organizationId: string) {
  const events = await prisma.auditEvent.findMany({
    where: { organizationId, entityType: "Client", action: testAthleteCreated },
    select: { entityId: true, metadata: true },
  });
  const ids = new Set<string>();
  for (const { entityId, metadata } of events) {
    if (entityId && metadata && typeof metadata === "object" && !Array.isArray(metadata)
      && metadata.version === 1 && metadata.synthetic === true) ids.add(entityId);
  }
  return [...ids];
}
