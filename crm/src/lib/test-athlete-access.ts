import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { clientAccessOrigin, organizationSlug } from "@/lib/client-access";
import { prisma } from "@/lib/prisma";

export const testAthleteCreated = "athlete.test_fixture.created.v1";
export const testAthleteArchived = "athlete.test_fixture.archived.v1";
export const testAthleteOpened = "athlete.test_fixture.preview_opened.v1";

// Exact current approved addresses hashed to avoid putting PII in application source.
// A matching current active OWNER/ADMIN in the Trainer org is still required.
const approvedStaff = new Set([
  "c21e2fad67d13499a02e31bd0443d70ff4a43ebf6c537f902e7e59d186d38faa",
  "c78d9d3a7ebbd28bf3d0ab00d75b5ec67c1561f26e85469405bfe49c6d53f860",
]);
type Actor = { id: string; organizationId: string; role: string; email?: string | null };
export async function mayManageTestAthletes(actor: Actor, db: Prisma.TransactionClient = prisma) {
  if (actor.role !== "OWNER" && actor.role !== "ADMIN") return false;
  const current = await db.user.findFirst({
    where: { id: actor.id, organizationId: actor.organizationId, organization: { slug: organizationSlug }, isActive: true },
    select: { email: true, role: true },
  });
  if (!current || current.role !== actor.role || !current.email) return false;
  const address = current.email.trim().toLowerCase();
  // The existing disposable walkthrough's exact loopback-only owner is not a production account.
  const origin = clientAccessOrigin();
  if (origin === "http://127.0.0.1:3121") return actor.role === "OWNER" && address === "coach@example.test";
  if (origin !== "https://delocotraining.miono.live") return false;
  return approvedStaff.has(createHash("sha256").update("trainer-test-staff:v1:" + address).digest("hex"));
}
const provenance = (organizationId: string) => ({ organizationId, entityType: "Client", action: { in: [testAthleteCreated, testAthleteArchived] } });
export async function isMarkedTestAthlete(id: string, db: Prisma.TransactionClient = prisma) {
  return !!(await db.auditEvent.findFirst({
    where: { entityType: "Client", entityId: id, action: testAthleteCreated }, select: { id: true },
  }));
}
const isolation = {
  status: "INACTIVE", userId: null, email: null, phone: null, assignedTrainerId: null, stripeCustomerId: null,
  goals: null, joinedAt: null, medicalNotes: null, privateNotes: null, optionalCoachingDataOptInAt: null,
  invoices: { none: {} }, subscriptions: { none: {} }, calendarEvents: { none: {} },
  checkIns: { none: {} }, progressEntries: { none: {} },
  athleteGoals: { none: {} }, coachAlerts: { none: {} }, dailyCoachingLogs: { none: {} }, nutritionHistory: { none: {} },
  nutritionPlan: { is: null }, onboardingAgreement: { is: null },
} satisfies Prisma.ClientWhereInput;

export function testAssignmentScope(organizationId: string): Prisma.ProgramAssignmentWhereInput {
  return {
    program: {organizationId},
    assignedBy: {organizationId},
    AND: [
      {OR:[{nutritionProgramId:null},{nutritionProgram:{organizationId}}]},
      {OR:[{habitProgramId:null},{habitProgram:{organizationId}}]},
    ],
  };
}
export async function availableTestAthletes(db: Prisma.TransactionClient, organizationId: string, id?: string) {
  const events = await db.auditEvent.findMany({ where: { ...provenance(organizationId), ...(id ? { entityId: id } : {}) },
    select: { entityId: true, action: true, metadata: true } });
  const created = new Map<string, number>();
  const archived = new Set<string>();
  for (const event of events) {
    if (!event.entityId) continue;
    if (event.action === testAthleteArchived) archived.add(event.entityId);
    else if (event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
      && event.metadata.version === 1 && event.metadata.synthetic === true) created.set(event.entityId, (created.get(event.entityId) ?? 0) + 1);
  }
  const ids = [...created].filter(([x,n]) => n === 1 && !archived.has(x)).map(([x]) => x);
  if (!ids.length) return [];
  return db.client.findMany({ where: { organizationId, id: { in: ids }, ...isolation, programAssignments:{every:testAssignmentScope(organizationId)} },
    select: { id: true, firstName: true, createdAt: true }, orderBy: { createdAt: "desc" } });
}
export function publicTestAthlete(row: {id:string;firstName:string;createdAt:Date}) {
  return {id:row.id, name:row.firstName, status:"available" as const, createdAt:row.createdAt.toISOString()};
}
