import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { parseAssignmentSnapshot } from "../src/lib/assignment-snapshot";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

async function main() {
  const assignments = await prisma.programAssignment.findMany({
    include: {
      program: {
        include: {
          routines: { include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { dayOffset: "asc" } },
          workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } } },
        },
      },
      assignedWorkoutTemplates: { select: { id: true } },
      assignedRoutines: { select: { id: true } },
      workoutSessions: { include: { results: true } },
    },
  });

  let snapshots = 0;
  let materialized = 0;
  let linkedSessions = 0;
  for (const assignment of assignments) {
    let snapshotValue = assignment.templateSnapshot;
    if (!snapshotValue) {
      const hasNutrition = Boolean(assignment.program.nutritionDefaults) || assignment.program.routines.some((routine) => routine.items.some((item) => item.type === "NUTRITION"));
      const hasHabits = assignment.program.routines.some((routine) => routine.items.some((item) => item.type === "HABIT"));
      snapshotValue = JSON.parse(JSON.stringify({ version: 1, workout: assignment.workoutEnabled ? assignment.program : null, nutrition: hasNutrition ? assignment.program : null, habits: hasHabits ? assignment.program : null }));
      await prisma.programAssignment.update({ where: { id: assignment.id }, data: { nutritionProgramId: hasNutrition ? assignment.programId : null, habitProgramId: hasHabits ? assignment.programId : null, templateSnapshot: JSON.parse(JSON.stringify(snapshotValue)) } });
      snapshots += 1;
    }

    const snapshot = parseAssignmentSnapshot(snapshotValue);
    if (!snapshot || assignment.assignedWorkoutTemplates.length || assignment.assignedRoutines.length) continue;

    await prisma.$transaction(async (tx) => {
      const templateMap = new Map<string, string>();
      const exerciseMap = new Map<string, string>();
      for (const revision of snapshot.workout?.workoutRevisions || []) {
        for (const template of revision.templates) {
          const created = await tx.assignedWorkoutTemplate.create({
            data: {
              programAssignmentId: assignment.id,
              sourceTemplateId: template.id,
              phaseName: revision.phaseName,
              phaseOverview: revision.phaseOverview,
              phaseGoal: revision.phaseGoal,
              phaseStage: revision.phaseStage,
              startWeek: revision.startWeek,
              endWeek: revision.endWeek,
              trackKey: revision.trackKey,
              name: template.name,
              dayLabel: template.dayLabel,
              scheduledDays: template.scheduledDays,
              sessionFocus: template.sessionFocus,
              bodyFocus: template.bodyFocus,
              purpose: template.purpose,
              sortOrder: template.sortOrder,
            },
          });
          templateMap.set(template.id, created.id);
          for (const exercise of template.exercises) {
            const copied = await tx.assignedWorkoutExercise.create({
              data: {
                assignedTemplateId: created.id,
                sourceExerciseId: exercise.id,
                movement: exercise.movement,
                sets: exercise.sets,
                reps: exercise.reps,
                target: exercise.target,
                intensity: exercise.intensity,
                intensityDescription: exercise.intensityDescription,
                rest: exercise.rest,
                cues: exercise.cues,
                intent: exercise.intent,
                videoUrl: exercise.videoUrl,
                weekOverrides: exercise.weekOverrides == null ? undefined : JSON.parse(JSON.stringify(exercise.weekOverrides)),
                sortOrder: exercise.sortOrder,
              },
            });
            exerciseMap.set(exercise.id, copied.id);
          }
        }
      }

      for (const [type, source] of [["NUTRITION", snapshot.nutrition], ["HABIT", snapshot.habits]] as const) {
        for (const [routineOrder, routine] of (source?.routines || []).entries()) {
          const items = routine.items.filter((item) => item.type === type);
          if (!items.length) continue;
          await tx.assignedRoutine.create({
            data: {
              programAssignmentId: assignment.id,
              sourceRoutineId: routine.id,
              type,
              name: routine.name,
              dayOffset: routine.dayOffset,
              sortOrder: routineOrder,
              items: { create: items.map((item, sortOrder) => ({ sourceItemId: item.id, title: item.title, target: item.target, instructions: item.instructions, sortOrder })) },
            },
          });
        }
      }

      for (const session of assignment.workoutSessions) {
        const assignedWorkoutTemplateId = session.workoutTemplateId ? templateMap.get(session.workoutTemplateId) : null;
        if (assignedWorkoutTemplateId) {
          await tx.workoutSession.update({ where: { id: session.id }, data: { assignedWorkoutTemplateId } });
          linkedSessions += 1;
        }
        for (const result of session.results) {
          const assignedWorkoutExerciseId = result.workoutExerciseId ? exerciseMap.get(result.workoutExerciseId) : null;
          if (assignedWorkoutExerciseId) await tx.workoutExerciseResult.update({ where: { id: result.id }, data: { assignedWorkoutExerciseId } });
        }
      }
      await tx.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, type: "CLIENT_INSTANCE_MATERIALIZED", metadata: { workoutTemplates: templateMap.size, exercises: exerciseMap.size } } });
    });
    materialized += 1;
  }
  console.log(`Backfilled ${snapshots} snapshots; materialized ${materialized} client programs; linked ${linkedSessions} workout sessions.`);
}

main().finally(() => prisma.$disconnect());
