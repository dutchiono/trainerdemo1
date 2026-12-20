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
}: {
  clients: { id: string; name: string }[];
  workoutPrograms: { id: string; name: string }[];
  nutritionPrograms: { id: string; name: string }[];
  habitPrograms: { id: string; name: string }[];
  today: string;
  defaultClientId?: string;
  testAccountId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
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
      setOpen(false);
      router.refresh();
    }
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
      <div className="mb-6 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white">
          New client program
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
        <h2 className="text-lg font-black">New client program</h2>
        <button type="button" onClick={() => { setOpen(false); setMessage(""); }} className="text-sm font-bold underline">Cancel</button>
      </div>
      <select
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
      </select>
      <select
        name="workoutProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No workout template</option>
        {workoutPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select>
      <select
        name="nutritionProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No nutrition template</option>
        {nutritionPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select>
      <select
        name="habitProgramId"
        className="rounded-lg border border-field-stone px-3 py-2"
      >
        <option value="">No habit template</option>
        {habitPrograms.map((program) => (
          <option key={program.id} value={program.id}>
            {program.name}
          </option>
        ))}
      </select>
      <input
        name="startsOn"
        type="date"
        defaultValue={today}
        required
        aria-label="Program start date"
        className="rounded-lg border border-field-stone px-3 py-2"
      />
      <input
        name="trackKey"
        defaultValue="STANDARD"
        aria-label="Athlete track"
        placeholder="Track: STANDARD"
        className="rounded-lg border border-field-stone px-3 py-2 uppercase"
      />
      <input
        name="weekOffset"
        type="number"
        defaultValue="0"
        aria-label="Starting week offset"
        title="Use 0 for week 1, 5 to begin at week 6"
        className="rounded-lg border border-field-stone px-3 py-2"
      />
      <p className="text-sm text-field-muted md:col-span-2 xl:col-span-4">
        Select at least one template. Any combination of workout, nutrition, and
        habits is valid. Track selects the athlete level. Week offset 0 starts
        at week 1; 5 starts at week 6. The program changes phases automatically
        as calendar weeks pass.
      </p>
      <div className="flex justify-end md:col-span-2 xl:col-span-4">
        <button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Create client program</button>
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
