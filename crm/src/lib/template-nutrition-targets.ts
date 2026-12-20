export const nutritionFields = ["caloriesTarget", "proteinGrams", "carbsGrams", "fatGrams", "waterOunces"] as const;
export type NutritionField = typeof nutritionFields[number];
export type NutritionTargets = Partial<Record<NutritionField, number | null>>;
export const nutritionLabels: Record<NutritionField, string> = { caloriesTarget: "Calories (kcal)", proteinGrams: "Protein (g)", carbsGrams: "Carbs (g)", fatGrams: "Fat (g)", waterOunces: "Water (oz)" };
export const nutritionTemplateCategory = "NUTRITION_TEMPLATE";

export type NutritionOverride = { category: string; field: string; targetId: string | null; value: unknown; action: string; scope: string; weekNumber: number | null; effectiveOn: Date | null; createdAt: Date; revision: number; id: string };
export type SharedNutritionValue = { target: number | null; through: string; excluded: string[] };
export type PersonalNutrition = NutritionTargets & { coachOverride?: boolean };
export const nutritionDay = (d: Date) => d.toISOString().slice(0, 10);
export const nutritionAddDays = (d: string, days: number) => nutritionDay(new Date(Date.parse(d + "T00:00:00Z") + days * 86400000));
export const nutritionWeek = (start: string, day: string, offset: number) => {
  const at = Date.parse(start + "T00:00:00Z"), startDow = new Date(at).getUTCDay();
  return Math.max(1, 1 + offset + Math.floor(((Date.parse(day + "T00:00:00Z") - at) / 86400000 + (startDow + 6) % 7) / 7));
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function readNutritionTargets(value: unknown): NutritionTargets {
  const source = object(value);
  return Object.fromEntries(nutritionFields.flatMap(field => (typeof source[field] === "number" && Number.isFinite(source[field])) || source[field] === null ? [[field, source[field]]] : []));
}

export function effectiveNutritionField(args: { defaults: NutritionTargets; personal: PersonalNutrition | null; overrides: NutritionOverride[]; day: string; week: number; field: NutritionField }) {
  const { defaults, personal, overrides, day, week, field } = args;
  const rows = overrides.filter(row => row.field === field && !row.targetId && (!row.effectiveOn || nutritionDay(row.effectiveOn) <= day))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.revision - b.revision || a.id.localeCompare(b.id));
  let manual: NutritionOverride | undefined, shared: NutritionOverride | undefined;
  for (const row of rows) {
    if (row.category === "NUTRITION" && (row.scope !== "WEEK" || row.weekNumber === week)) manual = row.action === "RESET" ? undefined : row;
    if (row.category === nutritionTemplateCategory && row.effectiveOn) {
      const value = object(row.value);
      if (typeof value.through === "string" && day <= value.through && Array.isArray(value.excluded) && !value.excluded.includes(day) && (typeof value.target === "number" || value.target === null)) if (!shared || row.revision >= shared.revision) shared = row;
    }
  }
  if (manual) return { value: typeof manual.value === "number" || manual.value === null ? manual.value : defaults[field] ?? personal?.[field] ?? null, custom: true, shared: false };
  if (personal?.coachOverride && personal[field] != null) return { value: personal[field], custom: true, shared: false };
  if (shared) {
    const target = (shared.value as SharedNutritionValue).target;
    return { value: target ?? personal?.[field] ?? null, custom: false, shared: true };
  }
  return { value: defaults[field] ?? personal?.[field] ?? null, custom: false, shared: false };
}

export function resolvedNutritionTargets(defaults: unknown, personal: PersonalNutrition | null, overrides: NutritionOverride[], day: string, week: number): NutritionTargets {
  const values = readNutritionTargets(defaults);
  return Object.fromEntries(nutritionFields.map(field => [field, effectiveNutritionField({defaults: values, personal, overrides, day, week, field}).value]));
}
