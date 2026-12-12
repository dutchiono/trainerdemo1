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
export type DailyEntry = { status: DailyStatus; actual: string | null };
type Targets = { caloriesTarget?: number | null; proteinGrams?: number | null; carbsGrams?: number | null; fatGrams?: number | null; waterOunces?: number | null };
type RoutineItem = { id: string; type: string; title: string; target: string | null; instructions: string | null };
type Plan = { assignmentId: string; currentWeek: number; nutritionTargets: Targets; currentWeekSlots: { isToday: boolean; dayNumber: number; sourceDayNumber: number | null; moveMode: string }[]; routines: { dayOffset: number; items: RoutineItem[] }[] };

export function dailyCoachingPlan(plan: Plan | null, nutrition: (Targets & { schedule?: unknown }) | null) {
  const targets = { ...nutrition, ...plan?.nutritionTargets };
  const schedule = Array.isArray(nutrition?.schedule) ? nutrition.schedule.filter((item): item is string => typeof item === "string") : [];
  const items: DailyItem[] = [];
  const metrics = [
    ["caloriesTarget", "Calories", "kcal"], ["proteinGrams", "Protein", "g"],
    ["carbsGrams", "Carbs", "g"], ["fatGrams", "Fat", "g"], ["waterOunces", "Water", "oz"],
  ] as const;
  for (const [key, title, unit] of metrics) {
    const value = targets[key];
    if (value != null) items.push({ key: "metric:" + key, kind: "NUTRITION", title, target: value + " " + unit, instructions: null, unit, assignmentId: plan?.assignmentId ?? null });
  }
  const slot = plan?.currentWeekSlots.find((day) => day.isToday);
  if (plan && slot) {
    const linkedDay = slot.moveMode === "WHOLE_DAY" ? slot.sourceDayNumber ?? slot.dayNumber : slot.dayNumber;
    const offset = (plan.currentWeek - 1) * 7 + linkedDay - 1;
    for (const routine of plan.routines.filter((item) => item.dayOffset === offset)) {
      for (const item of routine.items) {
        if (item.type !== "NUTRITION" && item.type !== "HABIT") continue;
        items.push({ key: "routine:" + plan.assignmentId + ":" + item.id, kind: item.type, title: item.title, target: item.target, instructions: item.instructions, unit: null, assignmentId: plan.assignmentId });
      }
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
export function latestDailyEntries<T extends { itemKey: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.itemKey)) return false;
    seen.add(row.itemKey);
    return true;
  });
}
