"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export function ClientProgramForm({
  clients,
  workoutPrograms,
  nutritionPrograms,
  habitPrograms,
  today,
  defaultClientId,
  testAccountId,
  fixedClient = false,
}: {
  clients: { id: string; name: string }[];
  workoutPrograms: { id: string; name: string; durationWeeks: number | null }[];
  nutritionPrograms: { id: string; name: string; durationWeeks: number | null }[];
  habitPrograms: { id: string; name: string; durationWeeks: number | null }[];
  today: string;
  defaultClientId?: string;
  testAccountId?: string;
  fixedClient?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(fixedClient);
  const [message, setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  const [offsetMax,setOffsetMax] = useState(259);
  const programs = [...workoutPrograms,...nutritionPrograms,...habitPrograms];
  function maximumOffset(values: Record<string, FormDataEntryValue>) {
    const chosen = programs.filter(program => [values.workoutProgramId,values.nutritionProgramId,values.habitProgramId].includes(program.id));
    return chosen.length ? Math.min(...chosen.map(program => Math.max(1,Math.min(260,program.durationWeeks||1))-1)) : 259;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (!values.workoutProgramId && !values.nutritionProgramId && !values.habitProgramId) { setMessage("Choose at least one workout, nutrition or habit template."); setSaving(false); return; }
    const offset = Number(values.weekOffset);
    const max = maximumOffset(values);
    if (!Number.isInteger(offset) || offset < 0 || offset > max) {setMessage(`Starting week offset must be between 0 and ${max} for all selected templates.`);setSaving(false);return;}
    try {
    const response = await fetch("/api/workouts/assign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });
    const result = (await response.json()) as { error?: string };
    setMessage(
      response.ok
        ? "Program assigned."
        : result.error || "Could not assign program",
    );
    if (response.ok) {
      if (!fixedClient) setOpen(false);
      else form.reset();
      setOffsetMax(259);
      router.refresh();
    }
    } catch { setMessage("Could not assign program. Please try again."); } finally { setSaving(false); }
  }
  if (!clients.length) return <p className="mb-4 text-sm text-field-muted">No eligible clients yet. <Link href="/clients" className="font-bold underline">Add a client</Link> to assign a program.</p>;
  if (!workoutPrograms.length && !nutritionPrograms.length && !habitPrograms.length) return <div className="my-3 rounded-xl border border-field-line p-3 text-sm"><p className="font-bold">No assignable templates yet</p><p className="mt-1 text-field-muted">Create a template in one of the existing editors, then assign it here.</p><div className="mt-2 flex flex-wrap gap-3 font-bold underline"><Link href="/programs">Workout templates</Link><Link href="/nutrition">Nutrition templates</Link><Link href="/habits">Habit templates</Link></div></div>;
  if (!open) {
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {message && <p role="status" className="text-sm font-bold text-field-forest">{message}</p>}
        <button type="button" onClick={() => {setOpen(true);setMessage("");}} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white">
          {fixedClient ? "Assign program or template" : "New client program"}
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={submit}
      onChange={event => {setOffsetMax(maximumOffset(Object.fromEntries(new FormData(event.currentTarget))));setMessage("");}}
      className="mb-6 grid gap-2 border-y border-field-line py-4 md:grid-cols-2 xl:grid-cols-4"
    >
      {testAccountId && <input type="hidden" name="testAccountId" value={testAccountId} />}
      <div className="flex items-center justify-between gap-3 md:col-span-2 xl:col-span-4">
        <h2 className="text-lg font-black">{fixedClient ? "Assign program or template" : "New client program"}</h2>
        {!fixedClient && <button type="button" onClick={() => { setOpen(false); setMessage(""); }} className="text-sm font-bold underline">Cancel</button>}
      </div>
      {fixedClient ? <input type="hidden" name="clientId" value={defaultClientId} /> : <select
        name="clientId"
        defaultValue={defaultClientId || ""}
        required
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">Select client</option>
        {clients.map((client) => (
          <option key={client.id} value={client.id}>
            {client.name}
          </option>
        ))}
      </select>}
      <label className="grid gap-1 min-w-0 text-sm font-bold">Workout template
      <select aria-label="Workout template"
        name="workoutProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No workout template</option>
        {workoutPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select></label>
      <label className="grid gap-1 min-w-0 text-sm font-bold">Nutrition template
      <select aria-label="Nutrition template"
        name="nutritionProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No nutrition template</option>
        {nutritionPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select></label>
      <label className="grid gap-1 min-w-0 text-sm font-bold">Habit template
      <select aria-label="Habit template"
        name="habitProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No habit template</option>
        {habitPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select></label>
      <label className="grid gap-1 min-w-0 text-sm font-bold">Effective date
      <input
        name="startsOn"
        type="date"
        defaultValue={today}
        required
        aria-label="Program start date"
        className="rounded-lg border border-field-stone px-3 py-2"
      /></label>
      <details className="md:col-span-2 xl:col-span-4 rounded-lg border border-field-line p-3"><summary className="cursor-pointer text-sm font-bold">Advanced settings</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 min-w-0 text-sm font-bold">Track
      <input
        name="trackKey"
        defaultValue="STANDARD"
        aria-label="Athlete track"
        placeholder="Track: STANDARD"
        className="rounded-lg border border-field-stone px-3 py-2 uppercase"
      /></label>
      <label className="grid gap-1 min-w-0 text-sm font-bold">Starting week offset
      <input
        name="weekOffset"
        type="number"
        min={0}
        max={offsetMax}
        step={1}
        required
        onInvalid={() => setMessage(`Starting week offset must be between 0 and ${offsetMax} for all selected templates.`)}
        defaultValue="0"
        aria-label="Starting week offset"
        title="Use 0 for week 1, 5 to begin at week 6"
        className="rounded-lg border border-field-stone px-3 py-2"
      /></label>
      </div><p className="mt-2 text-xs text-field-muted">Track selects the athlete level. Starting week offset 0 starts at week 1; 5 starts at week 6. Allowed offset for the selected templates: 0–{offsetMax}.</p></details>
      <p className="text-sm text-field-muted md:col-span-2 xl:col-span-4">
        Select at least one template. Any combination of workout, nutrition, and
        habits is valid. The selected pillars begin on the effective date; other active pillars stay in place. You can choose a past or future date. The program changes phases automatically as calendar weeks pass.
      </p>
      <div className="flex justify-end md:col-span-2 xl:col-span-4">
        <button disabled={saving} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-50">{saving ? "Assigning…" : "Assign program"}</button>
      </div>
      {message && (
        <p
          role="status"
          className="text-sm text-field-support-ink md:col-span-2 xl:col-span-4"
        >
          {message}
        </p>
      )}
    </form>
  );
}
