"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { calculatedNutritionTargets, nutritionFields, type NutritionField, type NutritionTargets } from "@/lib/template-nutrition-targets";
import { ACTIVITY_LABEL, GOAL_LABEL, type MacroInput } from "@/lib/nutrition";

type NutritionDraft = MacroInput & Record<NutritionField, number | null> & { trainingDaysPerWeek: number; coachOverride: boolean; scheduleText: string; notes: string };
type HistoryItem = { id: string; createdAt: string; goal: string; caloriesTarget: number | null; proteinGrams: number | null; carbsGrams: number | null; fatGrams: number | null; weightLb: string | null };
const field = "rounded-lg border border-field-stone bg-white px-3 py-2 min-w-0 w-full";
const labels: Record<NutritionField, string> = { caloriesTarget: "Calories", proteinGrams: "Protein (g)", carbsGrams: "Carbs (g)", fatGrams: "Fat (g)", waterOunces: "Water (oz)" };

export function NutritionPlanEditor({ clientId, initial, effectiveTargets, inheritedTargets, programFields, history }: {
  clientId: string; initial: NutritionDraft; effectiveTargets: NutritionTargets; inheritedTargets: NutritionTargets; programFields: NutritionField[]; history: HistoryItem[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [personalFields, setPersonalFields] = useState<NutritionField[]>(() => nutritionFields.filter(key => initial.coachOverride && initial[key] != null));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const calculated = useMemo(() => calculatedNutritionTargets(draft), [draft]);
  const personal = (key: NutritionField) => personalFields.includes(key);
  const programSpecific = (key: NutritionField) => programFields.includes(key);
  const value = (key: NutritionField) => programSpecific(key) ? effectiveTargets[key] : personal(key) ? draft[key] : inheritedTargets[key];
  function changeTarget(key: NutritionField, input: string) {
    setMessage("");
    setDraft(current => ({ ...current, [key]: input === "" ? null : Number(input) }));
    setPersonalFields(current => current.includes(key) ? current : [...current, key]);
  }
  function resetTarget(key: NutritionField) {
    setMessage("");
    setPersonalFields(current => current.filter(value => value !== key));
  }
  function useEstimate() {
    setMessage("");
    const available = nutritionFields.filter(key => !programSpecific(key));
    setDraft(current => ({ ...current, ...Object.fromEntries(available.map(key => [key, calculated[key]])) }));
    setPersonalFields(current => [...new Set([...current, ...available])]);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/nutrition/${clientId}`, { method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, coachOverride: personalFields.length > 0, personalFields, schedule: draft.scheduleText.split("\n").map(item => item.trim()).filter(Boolean) }) });
      const result = await response.json() as { error?: string; matchesEffective?: boolean | null };
      if (!response.ok) { setMessage(result.error || "Could not save nutrition targets."); return; }
      setMessage(result.matchesEffective === false ? "Saved. A program-specific adjustment still takes precedence for its scheduled dates." :
        result.matchesEffective === null ? "Saved. Could not verify today’s targets; reload to check." :
        "Nutrition targets saved. Inherited targets continue to follow the template.");
      router.refresh();
    } catch {
      setMessage("Could not save nutrition targets. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="border-t border-field-line p-5"><div className="flex flex-wrap items-start justify-between gap-3">
    <div><h2 className="text-xl font-black">Personal nutrition settings</h2><p className="text-sm text-field-muted">Edit only the targets that should differ for this athlete. The remaining targets follow the assigned template, with a calculated fallback if no template value is set.</p></div>
  </div>
    <form onSubmit={submit} className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{nutritionFields.map(key => <div key={key} className="grid content-start gap-1">
        <label className="grid gap-1 text-xs font-bold">{labels[key]}<input type="number" min="0" max="100000" step="1" disabled={programSpecific(key) || saving} required={personal(key) && !programSpecific(key)} value={value(key) ?? ""} placeholder="Not set" onChange={event => changeTarget(key, event.target.value)} className={`${field} disabled:bg-field-surface-muted`} /></label>
        <span className="text-xs text-field-muted">{programSpecific(key) ? "Program-specific adjustment" : personal(key) ? "Personal target" : "Inherited / calculated"}</span>
        {personal(key) && !programSpecific(key) && <button type="button" disabled={saving} className="justify-self-start text-xs font-bold text-field-forest underline" onClick={() => resetTarget(key)} aria-label={`Use inherited ${labels[key]}`}>Use inherited</button>}
      </div>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="submit" disabled={saving} className="rounded-lg bg-field-forest px-4 py-2 font-black text-white disabled:opacity-60">{saving ? "Saving…" : "Save nutrition targets"}</button>
        <p role="status" className="text-sm font-bold">{message}</p>
      </div>
      <details className="rounded-xl border border-field-line p-3"><summary className="cursor-pointer text-sm font-black">Nutrition calculator and coaching notes</summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm text-field-muted">The calculator is an estimate; it does not replace the athlete’s targets until chosen.</p>
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6"><label className="grid gap-1 text-xs font-bold">Weight (lb)<input type="number" step="0.1" value={draft.weightLb} onChange={(event) => setDraft({ ...draft, weightLb: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Height (in)<input type="number" step="0.1" value={draft.heightIn} onChange={(event) => setDraft({ ...draft, heightIn: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Age<input type="number" value={draft.age} onChange={(event) => setDraft({ ...draft, age: Number(event.target.value) })} className={field} /></label><label className="grid gap-1 text-xs font-bold">Sex<select value={draft.sex} onChange={(event) => setDraft({ ...draft, sex: event.target.value as MacroInput["sex"] })} className={field}><option value="MALE">Male</option><option value="FEMALE">Female</option></select></label><label className="grid gap-1 text-xs font-bold">Activity<select value={draft.activityLevel} onChange={(event) => setDraft({ ...draft, activityLevel: event.target.value as MacroInput["activityLevel"] })} className={field}>{Object.entries(ACTIVITY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="grid gap-1 text-xs font-bold">Goal<select value={draft.goal} onChange={(event) => setDraft({ ...draft, goal: event.target.value as MacroInput["goal"] })} className={field}>{Object.entries(GOAL_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{nutritionFields.map(key => <div key={key} className="rounded-lg bg-field-surface-muted p-2"><span className="block text-xs font-bold">{labels[key]}</span><strong>{calculated[key]}</strong></div>)}</div>
          <button type="button" disabled={saving} onClick={useEstimate} className="rounded-lg border border-field-stone px-4 py-2 font-bold">Use calculator values</button>
          <div className="grid gap-3 lg:grid-cols-2"><label className="grid gap-1 text-xs font-bold">Meal / supplement schedule · one item per line<textarea value={draft.scheduleText} onChange={(event) => setDraft({ ...draft, scheduleText: event.target.value })} className={`${field} min-h-32`} placeholder={'7:00 AM · Breakfast\n12:30 PM · Lunch\nPost-workout · Protein'} /></label><label className="grid gap-1 text-xs font-bold">Coach notes<textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} className={`${field} min-h-32`} /></label></div>
        </div>
      </details>
    </form>
    <details className="mt-5 border-t border-field-line pt-4"><summary className="cursor-pointer font-black">Revision history · {history.length}</summary>{history.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b border-field-line text-field-muted"><th className="py-2">Saved</th><th>Weight</th><th>Goal</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead><tbody>{history.map((item) => <tr key={item.id} className="border-b border-field-line"><td className="py-2">{new Date(item.createdAt).toLocaleDateString()}</td><td>{item.weightLb || "—"}</td><td>{GOAL_LABEL[item.goal as keyof typeof GOAL_LABEL] || item.goal}</td><td>{item.caloriesTarget ?? "Inherited"}</td><td>{item.proteinGrams ?? "Inherited"}</td><td>{item.carbsGrams ?? "Inherited"}</td><td>{item.fatGrams ?? "Inherited"}</td></tr>)}</tbody></table></div> : <p className="mt-2 text-sm text-field-muted">The first saved plan will start the history.</p>}</details>
  </section>;
}
