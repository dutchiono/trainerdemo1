"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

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
  workoutPrograms: { id: string; name: string }[];
  nutritionPrograms: { id: string; name: string }[];
  habitPrograms: { id: string; name: string }[];
  today: string;
  defaultClientId?: string;
  testAccountId?: string;
  fixedClient?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(fixedClient);
  const [message, setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (!values.workoutProgramId && !values.nutritionProgramId && !values.habitProgramId) { setMessage("Choose at least one workout, nutrition or habit template."); setSaving(false); return; }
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
      router.refresh();
    }
    } catch { setMessage("Could not assign program. Please try again."); } finally { setSaving(false); }
  }
  if (
    !clients.length ||
    (!workoutPrograms.length &&
      !nutritionPrograms.length &&
      !habitPrograms.length)
  )
    return null;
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
        defaultValue="0"
        aria-label="Starting week offset"
        title="Use 0 for week 1, 5 to begin at week 6"
        className="rounded-lg border border-field-stone px-3 py-2"
      /></label>
      <p className="text-sm text-field-muted md:col-span-2 xl:col-span-4">
        Select at least one template. Any combination of workout, nutrition, and
        habits is valid. The selected pillars begin on the effective date; other active pillars stay in place. You can choose a past or future date. Track selects the athlete level. Week offset 0 starts
        at week 1; 5 starts at week 6. The program changes phases automatically
        as calendar weeks pass.
      </p>
      <div className="flex justify-end md:col-span-2 xl:col-span-4">
        <button disabled={saving} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-50">{saving ? "Assigning…" : "Create client program"}</button>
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
