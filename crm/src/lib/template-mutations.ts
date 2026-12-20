import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { resolveWorkoutLineage } from "@/lib/workout-sync-lineage";
import { TemplateAdditionError } from "@/lib/template-additions-server";

export type TemplateKind = "HABIT" | "NUTRITION" | "WORKOUT";
const optionalText = (max: number) => z.string().trim().max(max).optional();
const exerciseOverride = z.object({ movement: optionalText(160), sets: optionalText(40), reps: optionalText(80), target: optionalText(80), intensity: optionalText(80), intensityDescription: optionalText(500), rest: optionalText(80), cues: optionalText(2000), intent: optionalText(2000), videoUrl: optionalText(500) });
const exercise = z.object({ sourceId: z.string().min(1).max(160).optional(), movement: z.string().trim().min(1).max(160), sets: optionalText(40), reps: optionalText(80), target: optionalText(80), intensity: optionalText(80), intensityDescription: optionalText(500), rest: optionalText(80), cues: optionalText(2000), intent: optionalText(2000), videoUrl: optionalText(500), weekOverrides: z.record(z.string().regex(/^\d+$/), exerciseOverride).optional() });
const workout = z.object({ sourceId: z.string().min(1).max(160).optional(), name: z.string().trim().min(1).max(160), dayLabel: z.string().trim().min(1).max(80), scheduledDays: z.array(z.number().int().min(1).max(7)).min(1).max(7), sessionFocus: z.string().trim().min(1).max(80), bodyFocus: optionalText(160), purpose: optionalText(500), exercises: z.array(exercise).min(1).max(100) });
export const workoutMutationSchema = z.object({ revisionId: z.string().optional(), name: z.string().trim().min(1).max(120), description: optionalText(2000), durationWeeks: z.number().int().min(1).max(260), phaseName: z.string().trim().min(1).max(120), phaseOverview: optionalText(2000), phaseGoal: optionalText(2000), phaseStage: z.enum(["START", "MIDDLE", "END", "CUSTOM"]), startWeek: z.number().int().min(1).max(260), endWeek: z.number().int().min(1).max(260), trackKey: z.string().trim().min(1).max(80), workouts: z.array(workout).min(1).max(30) }).refine((value) => value.endWeek >= value.startWeek && value.endWeek <= value.durationWeeks, { message: "Phase weeks must fit inside the program", path: ["endWeek"] });

const typeSchema = z.enum(["NUTRITION", "HABIT"]);

const createRoutineSchema = z.object({
  action: z.literal("createRoutine"),
  programId: z.string().min(1),
  type: typeSchema,
  name: z.string().trim().min(1).max(120),
  week: z.number().int().min(1).max(260),
  day: z.number().int().min(1).max(7),
  daily: z.boolean().default(false),
  everyWeek: z.boolean().default(false),
});

const addItemSchema = z.object({
  action: z.literal("addItem"),
  routineId: z.string().min(1),
  type: typeSchema,
  title: z.string().trim().min(1).max(160),
  target: z.string().trim().max(240).optional().default(""),
  instructions: z.string().trim().max(2000).optional().default(""),
});

const expectedItem = z.object({title:z.string(),target:z.string().nullable().optional(),instructions:z.string().nullable().optional()});
const expectedDay = z.object({name:z.string(),itemIds:z.array(z.string()).max(5000)});
const deleteSchema = z.object({
  action: z.enum(["deleteItem", "deleteRoutine"]),
  id: z.string().min(1),
  expected: z.union([expectedItem,expectedDay]).optional(),
});

const nutritionValuesSchema = z.object({
  caloriesTarget: z.number().int().min(0).max(20000).nullable(),
  proteinGrams: z.number().int().min(0).max(2000).nullable(),
  carbsGrams: z.number().int().min(0).max(3000).nullable(),
  fatGrams: z.number().int().min(0).max(1000).nullable(),
  waterOunces: z.number().int().min(0).max(1000).nullable(),
});
const nutritionDefaultsSchema = nutritionValuesSchema.extend({
  action: z.literal("setNutritionDefaults"), programId: z.string().min(1), expected:nutritionValuesSchema.optional(),
});

const updateItemSchema = z.object({
  action: z.literal("updateItem"), id: z.string().min(1), type: typeSchema, expected:expectedItem.optional(),
  title: z.string().trim().min(1).max(160), target: z.string().trim().max(240).optional().default(""),
  instructions: z.string().trim().max(2000).optional().default(""),
});
export const routineMutationSchema = z.union([createRoutineSchema, addItemSchema, deleteSchema, nutritionDefaultsSchema, updateItemSchema]);
export type RoutineMutation = z.infer<typeof routineMutationSchema>;
export type WorkoutMutation = z.infer<typeof workoutMutationSchema>;
export type WorkoutHeader = { id:string; workoutRevisions:{id:string; sourceSheetId:number|null; sourceRange:string|null}[] };
export function workoutRevisionKey(programId:string,payload:WorkoutMutation) {
  return `manual:${createHash("sha256").update(JSON.stringify([programId,payload])).digest("hex")}`;
}
export async function saveWorkoutTemplate(tx: Prisma.TransactionClient, organizationId: string, actorId: string, program: WorkoutHeader, payload: WorkoutMutation) {
  const revisionKey = workoutRevisionKey(program.id,payload);
  const current = payload.revisionId
    ? program.workoutRevisions.find((item) => item.id === payload.revisionId)
    : undefined;
  if (payload.revisionId && !current) throw new TemplateAdditionError("Phase not found", 404);
  const sourceTemplates = current ? await tx.workoutTemplate.findMany({
    where: { revisionId: current.id },
    select: { id: true, logicalId: true, exercises: { select: { id: true, logicalId: true } } },
  }) : [];
  const lineage = resolveWorkoutLineage(sourceTemplates, payload.workouts, revisionKey);
  if (!lineage) throw new TemplateAdditionError("These workout items no longer match this phase. Reload before saving.", 409);
  const result = await (async () => {
    await tx.program.update({ where: { id: program.id }, data: { name: payload.name, description: payload.description || null, durationWeeks: payload.durationWeeks, status: "ACTIVE" } });
    await tx.workoutPlanRevision.updateMany({
      where: {
        programId: program.id,
        active: true,
        ...(current
          ? { id: current.id }
          : { trackKey: payload.trackKey, startWeek: payload.startWeek, endWeek: payload.endWeek }),
      },
      data: { active: false },
    });
    const existing = await tx.workoutPlanRevision.findUnique({ where: { programId_revisionKey: { programId: program.id, revisionKey } } });
    if (existing) return tx.workoutPlanRevision.update({ where: { id: existing.id }, data: { active: true } });
    return tx.workoutPlanRevision.create({ data: {
      programId: program.id,
      revisionKey,
      phaseName: payload.phaseName,
      phaseOverview: payload.phaseOverview || null,
      phaseGoal: payload.phaseGoal || null,
      phaseStage: payload.phaseStage,
      startWeek: payload.startWeek,
      endWeek: payload.endWeek,
      trackKey: payload.trackKey,
      sourceSheetId: current?.sourceSheetId,
      sourceRange: current?.sourceRange,
      active: true,
      templates: { create: payload.workouts.map((template, templateIndex) => ({ logicalId: lineage[templateIndex].id, name: template.name, dayLabel: template.dayLabel, scheduledDays: [...new Set(template.scheduledDays)].sort(), sessionFocus: template.sessionFocus, bodyFocus: template.bodyFocus || null, purpose: template.purpose || null, sortOrder: templateIndex, exercises: { create: template.exercises.map(({ sourceId: _sourceId, ...item }, itemIndex) => ({ ...item, logicalId: lineage[templateIndex].exercises[itemIndex], sets: item.sets || null, reps: item.reps || null, target: item.target || null, intensity: item.intensity || null, intensityDescription: item.intensityDescription || null, rest: item.rest || null, cues: item.cues || null, intent: item.intent || null, videoUrl: item.videoUrl || null, weekOverrides: item.weekOverrides || undefined, sortOrder: itemIndex })) } })) },
    } });
  })();
  await tx.auditEvent.create({ data: { organizationId: organizationId, actorId: actorId, action: "workout_program.revised", entityType: "WorkoutPlanRevision", entityId: result.id, metadata: { programId: program.id, revisionKey } } });
  return { revisionId: result.id, revisionKey };
}
