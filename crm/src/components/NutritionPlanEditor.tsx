"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { nutritionFields, type NutritionTargets } from "@/lib/template-nutrition-targets";
import { ACTIVITY_LABEL, calculateMacros, GOAL_LABEL, type MacroInput } from "@/lib/nutrition";

type NutritionDraft = MacroInput & { trainingDaysPerWeek: number; caloriesTarget: number; proteinGrams: number; carbsGrams: number; fatGrams: number; waterOunces: number; coachOverride: boolean; scheduleText: string; notes: string };
type HistoryItem = { id: string; createdAt: string; goal: string; caloriesTarget: number | null; proteinGrams: number | null; carbsGrams: number | null; fatGrams: number | null; weightLb: string | null };
const field = "rounded-lg border border-field-stone bg-white px-3 py-2";

export function NutritionPlanEditor({ clientId, initial, effectiveTargets, history }: { clientId: string; initial: NutritionDraft; effectiveTargets: NutritionTargets; history: HistoryItem[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [overrideInitialized, setOverrideInitialized] = useState(initial.coachOverride);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const calculated = useMemo(() => calculateMacros(draft), [draft]);
  const targets = draft.coachOverride ? draft : { ...draft, caloriesTarget: calculated.calories, proteinGrams: calculated.protein, carbsGrams: calculated.carbs, fatGrams: calculated.fat, waterOunces: calculated.water };

  function toggleOverride(checked: boolean) {
    if (checked && !overrideInitialized) {
      const startingTargets = Object.fromEntries(nutritionFields.map(key => [key, effectiveTargets[key] ?? targets[key]]));
      setDraft({ ...draft, ...startingTargets, coachOverride: true });
      setOverrideInitialized(true);
    } else {
      setDraft({ ...draft, coachOverride: checked });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const response = await fetch(`/api/nutrition/${clientId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...targets, schedule: draft.scheduleText.split("\n").map((item) => item.trim()).filter(Boolean) }) });
    const result = await response.json() as { error?: string };
    setSaving(false);
    setMessage(response.ok ? "Nutrition revision saved." : result.error || "Could not save nutrition plan");
    if (response.ok) router.refresh();
  }

  return <section className="rounded-2xl border border-field-line bg-white p-5 xl:col-span-2"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">Personal nutrition settings</h2><p className="text-sm text-field-muted">Calculator, meal timing and revision history for this athlete. Calculator values are not necessarily the targets shown today. Turning on the override starts with today’s targets when set, and saving replaces the template defaults for this athlete.</p></div><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={draft.coachOverride} onChange={(event) => toggleOverride(event.target.checked)} /> Use these targets instead of template defaults</label></div>
    <form onSubmit={submit} className="mt-4 space-y-4"><div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6"><label className="grid gap-1 text-xs font-bold">Weight (lb)<input type="number" step="0.1" value={draft.weightLb} onChange={(event) => setDraft({ ...draft, weightLb: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Height (in)<input type="number" step="0.1" value={draft.heightIn} onChange={(event) => setDraft({ ...draft, heightIn: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Age<input type="number" value={draft.age} onChange={(event) => setDraft({ ...draft, age: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Sex<select value={draft.sex} onChange={(event) => setDraft({ ...draft, sex: event.target.value as MacroInput["sex"] })} className={field}><option value="MALE">Male</option><option value="FEMALE">Female</option></select></label><label className="grid gap-1 text-xs font-bold">Activity<select value={draft.activityLevel} onChange={(event) => setDraft({ ...draft, activityLevel: event.target.value as MacroInput["activityLevel"] })} className={field}>{Object.entries(ACTIVITY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="grid gap-1 text-xs font-bold">Goal<select value={draft.goal} onChange={(event) => setDraft({ ...draft, goal: event.target.value as MacroInput["goal"] })} className={field}>{Object.entries(GOAL_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{([['caloriesTarget','Calories'],['proteinGrams','Protein (g)'],['carbsGrams','Carbs (g)'],['fatGrams','Fat (g)'],['waterOunces','Water (oz)']] as const).map(([key, label]) => <label key={key} className="grid gap-1 text-xs font-bold">{label}<input type="number" disabled={!draft.coachOverride} value={targets[key]} onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })} className={`${field} disabled:bg-field-surface-muted`} /></label>)}</div>
      <div className="grid gap-3 lg:grid-cols-2"><label className="grid gap-1 text-xs font-bold">Meal / supplement schedule · one item per line<textarea value={draft.scheduleText} onChange={(event) => setDraft({ ...draft, scheduleText: event.target.value })} className={`${field} min-h-32`} placeholder={'7:00 AM · Breakfast\n12:30 PM · Lunch\nPost-workout · Protein'} /></label><label className="grid gap-1 text-xs font-bold">Coach notes<textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} className={`${field} min-h-32`} /></label></div>
      <div className="flex items-center justify-between gap-3"><p role="status" className="text-sm font-bold">{message}</p><button disabled={saving} className="rounded-lg bg-field-forest px-4 py-2 font-black text-white disabled:opacity-60">{saving ? "Saving…" : "Save nutrition revision"}</button></div>
    </form>
    <details className="mt-5 border-t border-field-line pt-4"><summary className="cursor-pointer font-black">Revision history · {history.length}</summary>{history.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b border-field-line text-field-muted"><th className="py-2">Saved</th><th>Weight</th><th>Goal</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead><tbody>{history.map((item) => <tr key={item.id} className="border-b border-field-line"><td className="py-2">{new Date(item.createdAt).toLocaleDateString()}</td><td>{item.weightLb || "—"}</td><td>{GOAL_LABEL[item.goal as keyof typeof GOAL_LABEL] || item.goal}</td><td>{item.caloriesTarget || "—"}</td><td>{item.proteinGrams || "—"}</td><td>{item.carbsGrams || "—"}</td><td>{item.fatGrams || "—"}</td></tr>)}</tbody></table></div> : <p className="mt-2 text-sm text-field-muted">The first saved plan will start the history.</p>}</details>
  </section>;
}
