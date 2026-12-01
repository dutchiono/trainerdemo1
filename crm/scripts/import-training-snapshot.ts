import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { trainingSnapshot } from "../src/data/training-snapshot";
import { exerciseLibrarySeed } from "../src/data/exercise-library";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

async function main() {
  const organization = await prisma.organization.findUniqueOrThrow({ where: { slug: "trainer-jon" } });
  const owner = await prisma.user.findFirstOrThrow({ where: { organizationId: organization.id, role: "OWNER" }, orderBy: { createdAt: "asc" } });
  await prisma.$transaction(async (tx) => {
    for (const [sortOrder, entry] of [...trainingSnapshot.sessionFocusGuide.map((item) => ({ ...item, type: "SESSION_FOCUS" as const })), ...trainingSnapshot.intensityGuide.map((item) => ({ ...item, type: "INTENSITY" as const }))].entries()) {
      await tx.trainingReference.upsert({ where: { organizationId_type_name: { organizationId: organization.id, type: entry.type, name: entry.name } }, update: {}, create: { organizationId: organization.id, ...entry, sortOrder } });
    }
    await tx.exerciseLibraryEntry.createMany({ data: exerciseLibrarySeed.map((entry, sortOrder) => ({ organizationId: organization.id, ...entry, sortOrder })), skipDuplicates: true });
  });
  const revisionKey = createHash("sha256").update(JSON.stringify(trainingSnapshot)).digest("hex");
  const program = await prisma.program.upsert({
    where: { organizationId_sourceKey: { organizationId: organization.id, sourceKey: "dwc-clean-slate" } },
    update: { name: trainingSnapshot.phaseName, description: trainingSnapshot.description, durationWeeks: trainingSnapshot.durationWeeks, status: "ACTIVE" },
    create: { organizationId: organization.id, createdById: owner.id, sourceKey: "dwc-clean-slate", name: trainingSnapshot.phaseName, description: trainingSnapshot.description, durationWeeks: trainingSnapshot.durationWeeks, status: "ACTIVE" },
  });
  const existing = await prisma.workoutPlanRevision.findUnique({ where: { programId_revisionKey: { programId: program.id, revisionKey } } });
  const activeRevision = await prisma.workoutPlanRevision.findFirst({ where: { programId: program.id, active: true }, select: { revisionKey: true } });
  const preserveManualRevision = activeRevision?.revisionKey.startsWith("manual:") ?? false;
  await prisma.$transaction(async (tx) => {
    if (!preserveManualRevision) await tx.workoutPlanRevision.updateMany({ where: { programId: program.id, active: true }, data: { active: false } });
    if (existing) {
      if (!preserveManualRevision) await tx.workoutPlanRevision.update({ where: { id: existing.id }, data: { active: true } });
      return;
    }
    await tx.workoutPlanRevision.create({
      data: {
        programId: program.id,
        revisionKey,
        phaseName: trainingSnapshot.phaseName,
        phaseOverview: trainingSnapshot.phaseOverview,
        phaseGoal: trainingSnapshot.phaseGoal,
        sourceSheetId: trainingSnapshot.sourceSheetId,
        sourceRange: trainingSnapshot.sourceRange,
        active: !preserveManualRevision,
        templates: { create: trainingSnapshot.workouts.map((workout, workoutIndex) => ({
          name: workout.name,
          dayLabel: workout.dayLabel,
          scheduledDays: workout.scheduledDays,
          sessionFocus: workout.sessionFocus,
          bodyFocus: workout.bodyFocus,
          purpose: workout.purpose,
          sortOrder: workoutIndex,
          sourceRow: workout.sourceRow,
          exercises: { create: workout.exercises.map((exercise, exerciseIndex) => ({ ...exercise, sortOrder: exerciseIndex })) },
        })) },
        guideEntries: { create: [
          ...trainingSnapshot.sessionFocusGuide.map((entry, sortOrder) => ({ ...entry, type: "SESSION_FOCUS" as const, sortOrder })),
          ...trainingSnapshot.intensityGuide.map((entry, sortOrder) => ({ ...entry, type: "INTENSITY" as const, sortOrder })),
        ] },
      },
    });
  });
  const demoClient = await prisma.client.findFirst({ where: { organizationId: organization.id, email: "alex@example.test" }, select: { id: true } });
  if (demoClient) {
    const startsOn = new Date("2026-11-30T12:00:00.000Z");
    await prisma.programAssignment.upsert({
      where: { programId_clientId_startsOn: { programId: program.id, clientId: demoClient.id, startsOn } },
      update: { status: "ACTIVE" },
      create: { programId: program.id, clientId: demoClient.id, assignedById: owner.id, startsOn, status: "ACTIVE" },
    });
  }
  console.log(`${preserveManualRevision ? "Preserved manual revision; staged" : "Imported"} ${trainingSnapshot.workouts.length} workouts for ${program.name} (${revisionKey.slice(0, 10)})`);
}

main().finally(() => prisma.$disconnect());
