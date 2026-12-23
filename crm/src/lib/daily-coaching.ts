import { nutritionFallback, nutritionFields, type PersonalNutrition } from "./template-nutrition-targets";

export type DailyStatus = "PENDING" | "COMPLETED" | "SKIPPED";
export type DailyItem = {
  key: string;
  kind: "NUTRITION" | "HABIT";
  title: string;
  target: string | null;
  instructions: string | null;
  unit: string | null;
  assignmentId: string | null;
};
export type DailyEntry = { status: DailyStatus; actual: string | null; assignmentId?: string | null; target?: string | null };
export function currentDailyEntry(item: DailyItem,entry?:DailyEntry) {
  if (!entry) return undefined;
  return (entry.assignmentId === undefined || entry.assignmentId === item.assignmentId) && (entry.target === undefined || entry.target === item.target) ? entry : undefined;
}
export const dailyPlanKey = (day:string,items:DailyItem[])=>JSON.stringify([day,...items.map(item=>[item.key,item.assignmentId,item.target])]);
export type DailyHistoryEntry = DailyEntry & { dayKey: string; itemKey: string; title: string; target: string | null; kind: string };
type Targets = { caloriesTarget?: number | null; proteinGrams?: number | null; carbsGrams?: number | null; fatGrams?: number | null; waterOunces?: number | null };
type RoutineItem = { id: string; type: string; title: string; target: string | null; instructions: string | null; assignmentId?: string };
type RoutineSlot = { dayNumber: number; sourceDayNumber: number | null; moveMode: string };
type Plan = { assignmentId: string; currentWeek: number; nutritionTargets: Targets; currentWeekSlots: (RoutineSlot & { isToday: boolean; dateKey?: string })[]; nutritionAssignmentId?: string | null; routinesByDate?: Record<string, RoutineItem[]>; routines: { dayOffset: number; items: RoutineItem[] }[] };

// Move each source day's routines exactly once. A rest day's own routines remain
// on that date when a workout day moves there; workout-only moves leave all routines alone.
export function routineItemsForDay<T>(week: number, day: number, slots: RoutineSlot[], routines: { dayOffset: number; items: T[] }[]): T[] {
  return routines.filter((routine) => {
    const source = routine.dayOffset - (week - 1) * 7 + 1;
    if (source < 1 || source > 7) return false;
    const moved = slots.find((slot) => slot.sourceDayNumber === source && slot.moveMode === "WHOLE_DAY");
    return (moved?.dayNumber ?? source) === day;
  }).flatMap((routine) => routine.items);
}

export function dailyCoachingPlan(plan: Plan | null, nutrition: (PersonalNutrition & { schedule?: unknown }) | null) {
  const targets = { ...Object.fromEntries(nutritionFields.map(field => [field, nutritionFallback(nutrition, field)])), ...plan?.nutritionTargets };
  const schedule = Array.isArray(nutrition?.schedule) ? nutrition.schedule.filter((item): item is string => typeof item === "string") : [];
  const items: DailyItem[] = [];
  const metrics = [
    ["caloriesTarget", "Calories", "kcal"], ["proteinGrams", "Protein", "g"],
    ["carbsGrams", "Carbs", "g"], ["fatGrams", "Fat", "g"], ["waterOunces", "Water", "oz"],
  ] as const;
  for (const [key, title, unit] of metrics) {
    const value = targets[key];
    if (value != null) items.push({ key: "metric:" + key, kind: "NUTRITION", title, target: value + " " + unit, instructions: null, unit, assignmentId: plan ? (plan.nutritionAssignmentId !== undefined ? plan.nutritionAssignmentId : plan.assignmentId) : null });
  }
  const slot = plan?.currentWeekSlots.find((day) => day.isToday);
  if (plan && slot) {
    for (const item of (slot.dateKey && plan.routinesByDate ? plan.routinesByDate[slot.dateKey] ?? [] : routineItemsForDay(plan.currentWeek, slot.dayNumber, plan.currentWeekSlots, plan.routines))) {
      if (item.type !== "NUTRITION" && item.type !== "HABIT") continue;
      const assignmentId = item.assignmentId ?? plan.assignmentId;
      items.push({ key: "routine:" + assignmentId + ":" + item.id, kind: item.type, title: item.title, target: item.target, instructions: item.instructions, unit: null, assignmentId });
    }
  }
  return { items, schedule };
}

export function validDailyActual(item: DailyItem, status: DailyStatus, actual: string) {
  if (status === "SKIPPED") return actual === "";
  if (item.unit && actual !== "" && (!/^\d+(\.\d{1,2})?$/.test(actual) || Number(actual) > 100000)) return false;
  return !(item.unit && status === "COMPLETED" && actual === "");
}

// The caller orders rows by descending revision ID. First row is authoritative.
export function latestDailyEntries<T extends { itemKey: string; dayKey?: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = (row.dayKey ?? "") + ":" + row.itemKey;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
