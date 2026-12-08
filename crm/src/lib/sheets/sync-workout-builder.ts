import "server-only";

import { prisma } from "@/lib/prisma";
import { fetchWorkbookSnapshot } from "./google-sheets";
import { parseWorkoutBuilderExercises, parseWorkoutBuilderSession } from "./workout-builder-workbook";

const sessionNames = ["Session 1", "Session 2", "Session 3", "Session 4"] as const;

function sourceProgramName(title: string) {
  return title
    .replace(/^CLAUDE-GENERATED[_\s-]*/i, "")
    .replace(/\s+-\s+Mist(?:\.xlsx)?$/i, "")
    .replace(/\.xlsx$/i, "")
    .trim() || "Workbook program";
}

export async function importWorkoutBuilderSource(organizationId: string, actorId: string, sourceId: string) {
  const source = await prisma.externalDataSource.findFirst({ where: { id: sourceId, organizationId, provider: "GOOGLE_SHEETS" } });
  if (!source) throw new Error("Workbook source not found.");
  const workbook = await fetchWorkbookSnapshot({ id: source.externalId, title: source.title, url: source.url, manifestVersion: source.manifestVersion });
  const rowsFor = (sheetName: string) => workbook.snapshot.valueRanges.find((range) => range.range.toLowerCase().replaceAll("'", "").includes(`${sheetName.toLowerCase()}!`))?.values || [];
  const rawRows = [rowsFor("Start Here"), rowsFor("Exercise Library"), ...sessionNames.map(rowsFor)];
  if (rawRows.slice(1).some((rows) => !rows.length)) throw new Error("This workbook is missing Exercise Library or one of the four Session tabs.");
  const fingerprint = workbook.fingerprint;
  if (source.lastAppliedFingerprint === fingerprint) {
    return { unchanged: true, exerciseCount: 0, sessionCount: 0, programId: null };
  }

  const exerciseRows = parseWorkoutBuilderExercises(rawRows[1]);
  const uniqueExercises = [...new Map(exerciseRows.map((entry) => [`${entry.name}\u0000${entry.focus}\u0000${entry.role}`, entry])).values()];
  const sessions = sessionNames.flatMap((name, index) => {
    const parsed = parseWorkoutBuilderSession(name, rawRows[index + 2]);
    return parsed ? [parsed] : [];
  });
  if (!uniqueExercises.length) throw new Error("No exercises were found in Exercise Library.");
  if (!sessions.length) throw new Error("No populated sessions were found in Session 1–4.");

  const sourceKey = `google-workout-builder:${source.externalId}`;
  const programName = sourceProgramName(source.title);
  const startHereDescription = String(rawRows[0]?.[1]?.[1] ?? "").trim();
  const result = await prisma.$transaction(async (tx) => {
    const existingExercises = await tx.exerciseLibraryEntry.findMany({ where: { organizationId } });
    const existingByKey = new Map(existingExercises.map((entry) => [`${entry.name}\u0000${entry.focus}\u0000${entry.role}`, entry]));
    let createdExercises = 0;
    let updatedExercises = 0;
    for (const entry of uniqueExercises) {
      const key = `${entry.name}\u0000${entry.focus}\u0000${entry.role}`;
      const existing = existingByKey.get(key);
      if (existing) {
        await tx.exerciseLibraryEntry.update({ where: { id: existing.id }, data: {
          subcategory: entry.subcategory || existing.subcategory,
          equipment: entry.equipment || existing.equipment,
          notes: entry.notes || existing.notes,
          cues: entry.notes || existing.cues,
          active: true,
        } });
        updatedExercises += 1;
      } else {
        await tx.exerciseLibraryEntry.create({ data: {
          organizationId,
          name: entry.name,
          focus: entry.focus,
          role: entry.role,
          subcategory: entry.subcategory || null,
          equipment: entry.equipment || null,
          notes: entry.notes || null,
          cues: entry.notes || null,
          sortOrder: existingExercises.length + createdExercises,
        } });
        createdExercises += 1;
      }
    }

    let program = await tx.program.findUnique({ where: { organizationId_sourceKey: { organizationId, sourceKey } } });
    if (!program) {
      program = await tx.program.create({ data: {
        organizationId,
        createdById: actorId,
        name: programName,
        description: startHereDescription || "Imported from Jon's workout-builder workbook.",
        durationWeeks: 1,
        sourceKey,
        status: "ACTIVE",
      } });
    } else {
      await tx.program.update({ where: { id: program.id }, data: { status: "ACTIVE" } });
    }

    const revisionKey = `sheet:${fingerprint.slice(0, 20)}`;
    await tx.workoutPlanRevision.updateMany({ where: { programId: program.id, active: true }, data: { active: false } });
    const priorRevision = await tx.workoutPlanRevision.findUnique({ where: { programId_revisionKey: { programId: program.id, revisionKey } } });
    const revision = priorRevision
      ? await tx.workoutPlanRevision.update({ where: { id: priorRevision.id }, data: { active: true } })
      : await tx.workoutPlanRevision.create({ data: {
      programId: program.id,
      revisionKey,
      phaseName: sessions[0]?.weekBlock || "Workbook sessions",
      phaseOverview: startHereDescription || null,
      phaseGoal: "Complete the assigned sessions for this block.",
      phaseStage: "CUSTOM",
      startWeek: 1,
      endWeek: 1,
      trackKey: "STANDARD",
      active: true,
      templates: { create: sessions.map((session, sessionIndex) => ({
        name: session.focus ? `${session.name} · ${session.focus}` : session.name,
        dayLabel: session.name,
        scheduledDays: [sessionIndex + 1],
        sessionFocus: session.focus || "Practice",
        bodyFocus: session.focus || null,
        purpose: session.notes || null,
        sortOrder: sessionIndex,
        exercises: { create: session.exercises.map((exercise, exerciseIndex) => {
          const library = uniqueExercises.find((entry) => entry.name === exercise.movement && (!session.focus || entry.focus === session.focus));
          return {
            movement: exercise.movement,
            sets: exercise.sets || null,
            reps: exercise.reps || null,
            target: exercise.target || null,
            rest: exercise.rest || null,
            cues: exercise.notes || library?.notes || null,
            intent: null,
            sortOrder: exerciseIndex,
          };
        }) },
      })) },
    } });

    return { programId: program.id, revisionId: revision.id, createdExercises, updatedExercises };
  });

  await prisma.importBatch.upsert({
    where: { sourceId_fingerprint: { sourceId: source.id, fingerprint } },
    update: { status: "APPLIED", appliedAt: new Date(), summary: { adapter: "WORKOUT_BUILDER", exerciseCount: uniqueExercises.length, sessionCount: sessions.length, programId: result.programId } },
    create: { organizationId, sourceId: source.id, createdById: actorId, status: "APPLIED", fingerprint, appliedAt: new Date(), summary: { adapter: "WORKOUT_BUILDER", exerciseCount: uniqueExercises.length, sessionCount: sessions.length, programId: result.programId } },
  });
  await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "IN_SYNC", lastCheckedAt: new Date(), lastSyncedAt: new Date(), lastObservedFingerprint: fingerprint, lastAppliedFingerprint: fingerprint, lastError: null } });
  await prisma.auditEvent.create({ data: { organizationId, actorId, action: "spreadsheet.workout_builder_imported", entityType: "ExternalDataSource", entityId: source.id, metadata: { programId: result.programId, exerciseCount: uniqueExercises.length, sessionCount: sessions.length } } });
  return { unchanged: false, exerciseCount: uniqueExercises.length, sessionCount: sessions.length, ...result };
}

