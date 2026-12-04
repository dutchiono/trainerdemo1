"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function WorkoutAssignmentForm({ clients, programs, today, defaultClientId }: { clients: { id: string; name: string }[]; programs: { id: string; name: string }[]; today: string; defaultClientId?: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const response = await fetch("/api/workouts/assign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Program assigned." : result.error || "Could not assign program");
    if (response.ok) router.refresh();
  }
  if (!clients.length || !programs.length) return null;
  return <form onSubmit={submit} className="mb-6 grid gap-3 rounded-2xl border border-[#D9D5CC] bg-white p-5 md:grid-cols-[1fr_1fr_170px_auto]"><select name="clientId" defaultValue={defaultClientId || ""} required className="rounded-lg border border-[#C7C0B3] px-3 py-2"><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select><select name="programId" required className="rounded-lg border border-[#C7C0B3] px-3 py-2"><option value="">Select workout program</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select><input name="startsOn" type="date" defaultValue={today} required aria-label="Phase start date" className="rounded-lg border border-[#C7C0B3] px-3 py-2" /><button className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white">Assign phase</button><p className="text-sm text-[#6B665E] md:col-span-4">Future start dates add the phase to the athlete’s roadmap without replacing the workout they are doing now.</p>{message && <p role="status" className="text-sm text-[#524E48] md:col-span-4">{message}</p>}</form>;
}
