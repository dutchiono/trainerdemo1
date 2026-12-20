"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function CreateWorkoutProgram({ sources }: { sources: { id: string; name: string; durationWeeks: number }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [durationWeeks, setDurationWeeks] = useState(12);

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
        durationWeeks,
        sourceProgramId: sourceId || undefined,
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
    return <div className="flex justify-end"><button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white">New workout template</button></div>;
  }

  return <form onSubmit={submit} className="grid gap-3 border-y border-field-line py-4 md:grid-cols-[1fr_180px]">
    <div className="flex items-center justify-between gap-3 md:col-span-2"><h2 className="text-lg font-black">New workout template</h2><button type="button" onClick={() => { setOpen(false); setError(""); }} className="text-sm font-bold underline">Cancel</button></div>
    <label className="grid gap-1 text-sm font-bold">Program name<input name="name" required maxLength={120} autoFocus placeholder="Example: Strength Foundation" className="rounded-lg border border-field-stone bg-white px-3 py-2" /></label>
    <label className="grid gap-1 text-sm font-bold">Total weeks<input name="durationWeeks" type="number" min="1" max="260" value={durationWeeks} onChange={(event) => setDurationWeeks(Number(event.target.value))} required className="rounded-lg border border-field-stone bg-white px-3 py-2" /></label>
    <label className="grid gap-1 text-sm font-bold md:col-span-2">Start from<select value={sourceId} onChange={(event) => { const next = event.target.value; setSourceId(next); const source = sources.find((item) => item.id === next); if (source) setDurationWeeks(source.durationWeeks); }} className="rounded-lg border border-field-stone bg-white px-3 py-2"><option value="">Blank template</option>{sources.map((source) => <option key={source.id} value={source.id}>Copy all phases and sessions from {source.name}</option>)}</select><span className="font-normal text-field-muted">The copy is independent. Editing it will not change the source or past workout history.</span></label>
    <label className="grid gap-1 text-sm font-bold md:col-span-2">Description <span className="font-normal text-field-muted">(optional)</span><textarea name="description" maxLength={2000} placeholder="Who this template is for and what it is designed to accomplish" className="min-h-20 rounded-lg border border-field-stone bg-white px-3 py-2" /></label>
    <div className="flex justify-end md:col-span-2"><button disabled={saving} className="rounded-lg bg-field-forest px-4 py-2 font-black text-white disabled:opacity-60">{saving ? "Creating…" : "Create template"}</button></div>
    {error && <p role="alert" className="text-sm font-bold text-red-700 md:col-span-2">{error}</p>}
  </form>;
}
