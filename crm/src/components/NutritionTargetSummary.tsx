import { nutritionFields, type NutritionTargetChange, type NutritionTargets } from "@/lib/template-nutrition-targets";

const labels = {
  caloriesTarget: ["Calories", "kcal"], proteinGrams: ["Protein", "g"],
  carbsGrams: ["Carbs", "g"], fatGrams: ["Fat", "g"], waterOunces: ["Water", "oz"],
} as const;

export function NutritionTargetSummary({ targets, nextChange }: { targets: NutritionTargets; nextChange?: NutritionTargetChange }) {
  const hasTargets = nutritionFields.some(field => targets[field] != null);
  const date = nextChange && new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(nextChange.date + "T00:00:00Z"));
  return (
    <section aria-label="Today’s nutrition targets" className="rounded-2xl border border-field-line bg-white p-5">
      <h2 className="text-xl font-black">Today’s nutrition targets</h2>
      <p className="mt-1 text-sm text-field-muted">These are the targets the athlete sees today, after any personal overrides.</p>
      {hasTargets ? (
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {nutritionFields.map(field => (
            <div key={field} className="rounded-lg bg-field-surface-muted px-3 py-2">
              <dt className="text-xs text-field-muted">{labels[field][0]}</dt>
              <dd className="mt-0.5 font-black">{targets[field] == null ? "Not set" : targets[field] + " " + labels[field][1]}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="mt-3 text-sm">No nutrition targets are set for today.</p>}
      {nextChange && (
        <section aria-label="Next nutrition target change" className="mt-4 border-t border-field-line pt-3">
          <h3 className="text-sm font-black">Next change: <time dateTime={nextChange.date}>{date}</time></h3>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {nutritionFields.filter(field => Object.prototype.hasOwnProperty.call(nextChange.targets, field)).map(field => (
              <div key={field} className="flex gap-1.5">
                <dt>{labels[field][0]}:</dt>
                <dd className="font-bold">{nextChange.targets[field] == null ? "Not set" : nextChange.targets[field] + " " + labels[field][1]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </section>
  );
}
