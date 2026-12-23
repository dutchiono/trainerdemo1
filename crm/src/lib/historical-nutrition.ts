import { nutritionFields, resolvedNutritionTargets, type NutritionTargets, type NutritionOverride, type PersonalNutrition } from "./template-nutrition-targets";

type DatedPersonal = PersonalNutrition & { createdAt: Date; updatedAt: Date };
export type PersonalNutritionRevision = PersonalNutrition & { id: string; createdAt: Date };
export type LoggedNutritionTarget = { dayKey: string; itemKey: string; target: string | null };
const metricUnits = { caloriesTarget: "kcal", proteinGrams: "g", carbsGrams: "g", fatGrams: "g", waterOunces: "oz" } as const;

const comparable = (row: PersonalNutritionRevision) => [
  ...nutritionFields.map(field => row[field] ?? null), Boolean(row.coachOverride),
  row.weightLb == null ? null : Number(row.weightLb), row.heightIn == null ? null : Number(row.heightIn),
  row.age ?? null, row.sex ?? null, row.activityLevel ?? null, row.goal ?? null,
];

/** A complete earlier snapshot is evidence; the latest personal plan is not
 * evidence of its earlier values if it was edited after that day. */
export function personalNutritionOnDay(args: {
  current: DatedPersonal | null; revisions: PersonalNutritionRevision[];
  day: string; today: string; localDay: (date: Date) => string;
}): { known: boolean; personal: PersonalNutrition | null } {
  const { current, revisions, day, today, localDay } = args;
  if (day >= today || (current && localDay(current.createdAt) <= day && localDay(current.updatedAt) <= day)) {
    return { known: true, personal: current };
  }
  const eligible = revisions.filter(row => localDay(row.createdAt) <= day)
    .sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  const revision = eligible[0];
  if (revision) {
    // If exact-timestamp revisions disagree there is no reliable order. Do
    // not turn ambiguous legacy data into a false historical target.
    if (eligible.some(row => row.createdAt.getTime() === revision.createdAt.getTime() &&
        JSON.stringify(comparable(row)) !== JSON.stringify(comparable(revision)))) {
      return { known: false, personal: null };
    }
    return { known: true, personal: revision };
  }
  if (!current || localDay(current.createdAt) > day) return { known: true, personal: null };
  return { known: false, personal: null };
}

/** Weekly display only: earlier logged targets are immutable evidence.
 * Today/future still use live precedence, so a changed target today remains
 * actionable and its earlier log stays separately visible in DailyCoaching. */
export function nutritionTargetsForHistoricalDay(args: {
  defaults: unknown; current: DatedPersonal | null; revisions: PersonalNutritionRevision[];
  overrides: NutritionOverride[]; logs: LoggedNutritionTarget[];
  day: string; today: string; week: number; localDay: (date: Date) => string;
}): NutritionTargets {
  const { defaults, current, overrides, logs, day, today, week, localDay } = args;
  if (day >= today) return resolvedNutritionTargets(defaults,current,overrides,day,week);
  const history = personalNutritionOnDay(args);
  // Undated manual changes apply from their recorded local day for historical
  // display, not retroactively; dated shared schedule changes retain their dates.
  const pastOverrides = overrides.filter(row => row.effectiveOn || localDay(row.createdAt) <= day);
  const targets: NutritionTargets = history.known
    ? resolvedNutritionTargets(defaults,history.personal,pastOverrides,day,week)
    : {};
  for (const field of nutritionFields) {
    // Logs arrive in descending revision ID; only the latest record for this
    // exact metric/day is authoritative. Never substitute the logged actual.
    const logged = logs.find(row => row.dayKey === day && row.itemKey === "metric:" + field);
    if (!logged?.target) continue;
    const target = logged.target.match(/^([0-9]+(?:\.[0-9]+)?) (g|kcal|oz)$/);
    if (target && target[2] === metricUnits[field] && Number.isFinite(Number(target[1]))) targets[field] = Number(target[1]);
    else delete targets[field];
  }
  return targets;
}
