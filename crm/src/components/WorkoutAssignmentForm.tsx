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
}: {
  clients: { id: string; name: string }[];
  workoutPrograms: { id: string; name: string }[];
  nutritionPrograms: { id: string; name: string }[];
  habitPrograms: { id: string; name: string }[];
  today: string;
  defaultClientId?: string;
}) {
  const router = useRouter();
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
    if (response.ok) router.refresh();
  }
  if (
    !clients.length ||
    (!workoutPrograms.length &&
      !nutritionPrograms.length &&
      !habitPrograms.length)
  )
    return null;
  return (
    <form
      onSubmit={submit}
      className="mb-6 grid gap-2 border-y border-[#D9D5CC] py-4 md:grid-cols-2 xl:grid-cols-4"
    >
      <select
        name="clientId"
        defaultValue={defaultClientId || ""}
        required
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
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
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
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
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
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
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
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
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
      />
      <input
        name="trackKey"
        defaultValue="STANDARD"
        aria-label="Athlete track"
        placeholder="Track: STANDARD"
        className="rounded-lg border border-[#C7C0B3] px-3 py-2 uppercase"
      />
      <input
        name="weekOffset"
        type="number"
        defaultValue="0"
        aria-label="Starting week offset"
        title="Use 0 for week 1, 5 to begin at week 6"
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
      />
      <button className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white">
        Create client program
      </button>
      <p className="text-sm text-[#6B665E] md:col-span-2 xl:col-span-4">
        Select at least one template. Any combination of workout, nutrition, and
        habits is valid. Track selects the athlete level. Week offset 0 starts
        at week 1; 5 starts at week 6. The program changes phases automatically
        as calendar weeks pass.
      </p>
      {message && (
        <p
          role="status"
          className="text-sm text-[#524E48] md:col-span-2 xl:col-span-4"
        >
          {message}
        </p>
      )}
    </form>
  );
}
