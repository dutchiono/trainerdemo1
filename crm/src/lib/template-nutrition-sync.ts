import type { Prisma } from "@/generated/prisma/client";
import { assignmentEndDate } from "@/lib/calendar-day-key";
import { effectiveNutritionField, nutritionFallback, nutritionAddDays, nutritionDay, nutritionFields, nutritionLabels, nutritionTemplateCategory, nutritionWeek, readNutritionTargets, type NutritionField, type SharedNutritionValue } from "@/lib/template-nutrition-targets";

export type NutritionApplyRow = { field: NutritionField; effective: string; value: SharedNutritionValue; count: number; revision: number };
type PlanInput = { assignmentId: string; clientId: string; startsOn: Date; endsOn: Date | null; durationWeeks: number | null; weekOffset: number; weekStartsSunday?: boolean; fromDate: string; frozen: unknown; previous: unknown; next: unknown };
const displayTarget = (n: number | null | undefined) => n == null ? "not set" : String(n);

export async function planTemplateNutrition(tx: Prisma.TransactionClient, input: PlanInput) {
  const { assignmentId, clientId, startsOn, endsOn, durationWeeks, weekOffset, weekStartsSunday, fromDate, frozen, previous, next } = input;
  const start = nutritionDay(startsOn);
  const effective = fromDate > start ? fromDate : start;
  const programEnd = assignmentEndDate(start, Math.min(260, durationWeeks ?? 0) - weekOffset, weekStartsSunday);
  const through = endsOn && nutritionDay(endsOn) < programEnd ? nutritionDay(endsOn) : programEnd;
  const before = readNutritionTargets(previous), after = readNutritionTargets(next);
  const fields = nutritionFields.filter(field => (before[field] ?? null) !== (after[field] ?? null));
  const rows: NutritionApplyRow[] = [];
  const changes: { type: "edit"; label: string; count: number; dates: string[] }[] = [];
  const skips: { reason: string; count: number }[] = [];
  if (!fields.length) return { rows, changes, skips };
  if (!durationWeeks || !Number.isInteger(weekOffset) || weekOffset < 0 || weekOffset >= Math.min(260, durationWeeks) || effective > through) return { rows, changes, skips: [{ reason: "Outside this assignment’s dates", count: fields.length }] };
  const [overrides, personal, logs] = await Promise.all([
    tx.programAssignmentOverride.findMany({where: {programAssignmentId: assignmentId, category: {in: ["NUTRITION", nutritionTemplateCategory]}, targetId: null}}),
    tx.nutritionPlan.findUnique({where: {clientId}, select: {coachOverride: true, caloriesTarget: true, proteinGrams: true, carbsGrams: true, fatGrams: true, waterOunces: true, weightLb: true, heightIn: true, age: true, sex: true, activityLevel: true, goal: true}}),
    tx.dailyCoachingLog.findMany({where: {clientId, kind: "NUTRITION", dayKey: {gte: effective, lte: through}, itemKey: {in: fields.map(field => "metric:" + field)}}, select: {dayKey: true, itemKey: true}}),
  ]);
  const logged = new Set(logs.map(log => log.dayKey + ":" + log.itemKey));
  const defaults = readNutritionTargets(frozen);
  let customized = 0, loggedCount = 0, unchanged = 0;
  for (const field of fields) {
    const target = after[field] ?? null;
    const dates: string[] = [], excluded: string[] = [];
    let retainsBaseline = false;
    for (let day = effective; day <= through; day = nutritionAddDays(day, 1)) {
      const old = effectiveNutritionField({defaults, personal, overrides, day, week: nutritionWeek(start, day, weekOffset, weekStartsSunday), field});
      if (logged.has(day + ":metric:" + field)) { loggedCount++; excluded.push(day); continue; }
      if (old.custom) {
        // Keep the template baseline current underneath a personal or
        // assignment-specific target. Its visible value does not change.
        // If personalization is removed later, current inherited values
        // become available without reassigning or rewriting history.
        customized++; retainsBaseline = true; continue;
      }
      if (old.value === (target ?? nutritionFallback(personal, field, true))) { unchanged++; continue; }
      dates.push(day);
    }
    if (!dates.length && !retainsBaseline) continue;
    rows.push({field, effective, value: {target, through, excluded}, count: dates.length, revision: 1 + Math.max(0, ...overrides.filter(row => row.category === nutritionTemplateCategory && row.field === field).map(row => row.revision))});
    if (dates.length) changes.push({type: "edit", label: nutritionLabels[field] + ": " + displayTarget(before[field]) + " → " + displayTarget(target), count: dates.length, dates});
  }
  if (customized) skips.push({reason: "Client-specific nutrition targets were kept", count: customized});
  if (loggedCount) skips.push({reason: "Previously logged nutrition dates were kept", count: loggedCount});
  if (unchanged) skips.push({reason: "These nutrition dates already have the requested target", count: unchanged});
  return {rows, changes, skips};
}

export async function applyTemplateNutrition(tx: Prisma.TransactionClient, input: {assignmentId: string; actorId: string; rows: NutritionApplyRow[]}) {
  const {assignmentId, actorId, rows} = input;
  if (!rows.length) return 0;
  const result = await tx.programAssignmentOverride.createMany({data: rows.map(row => ({
    programAssignmentId: assignmentId, category: nutritionTemplateCategory, targetId: null, field: row.field,
    value: row.value, revision: row.revision, scope: "ASSIGNMENT", effectiveOn: new Date(row.effective + "T00:00:00Z"), createdById: actorId,
  }))});
  if (result.count !== rows.length) throw new Error("Could not apply all reviewed nutrition target changes");
  return rows.reduce((n, row) => n + row.count, 0);
}
