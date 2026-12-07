"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function CreateWorkoutProgram() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/workouts/programs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: form.get("name"),
        description: form.get("description"),
        durationWeeks: Number(form.get("durationWeeks")),
      }),
    });
    const result = (await response.json()) as { id?: string; error?: string };
    if (!response.ok || !result.id) {
      setError(result.error || "Could not create program");
      setSaving(false);
      return;
    }
    router.push(`/workouts/programs/${result.id}`);
    router.refresh();
  }

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-[#2A2926] px-4 py-2.5 text-sm font-black text-white">Create new program</button>;
  }

  return <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-[#BDB2A1] bg-[#F6F6F2] p-4 md:grid-cols-[1fr_150px_auto]">
    <label className="grid gap-1 text-sm font-bold">Program name<input name="name" required maxLength={120} autoFocus placeholder="Example: Strength Foundation" className="rounded-lg border border-[#C7C0B3] bg-white px-3 py-2" /></label>
    <label className="grid gap-1 text-sm font-bold">Total weeks<input name="durationWeeks" type="number" min="1" max="260" defaultValue="12" required className="rounded-lg border border-[#C7C0B3] bg-white px-3 py-2" /></label>
    <div className="flex items-end gap-2"><button disabled={saving} className="rounded-lg bg-[#2A2926] px-4 py-2 font-black text-white disabled:opacity-60">{saving ? "Creating…" : "Create & build"}</button><button type="button" onClick={() => { setOpen(false); setError(""); }} className="rounded-lg border border-[#BDB2A1] bg-white px-4 py-2 font-bold">Cancel</button></div>
    <label className="grid gap-1 text-sm font-bold md:col-span-3">Description <span className="font-normal text-[#6B665E]">(optional)</span><textarea name="description" maxLength={2000} placeholder="Who this program is for and what it is designed to accomplish" className="min-h-20 rounded-lg border border-[#C7C0B3] bg-white px-3 py-2" /></label>
    {error && <p role="alert" className="text-sm font-bold text-red-700 md:col-span-3">{error}</p>}
  </form>;
}
