"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function ProgramForm({ kind = "Program" }: { kind?: "Nutrition" | "Habit" | "Program" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const response = await fetch("/api/programs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });
    if (!response.ok)
      return setError(
        (await response.json()).error || "Could not create program",
      );
    form.reset();
    setError("");
    setOpen(false);
    router.refresh();
  }
  if (!open) {
    return (
      <div className="mb-6 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white">
          New {kind.toLowerCase()} template
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={submit}
      className="mb-6 grid gap-3 border-y border-field-line py-4 md:grid-cols-[1fr_120px_2fr]"
    >
      <div className="flex items-center justify-between gap-3 md:col-span-3">
        <h2 className="text-lg font-black">New {kind.toLowerCase()} template</h2>
        <button type="button" onClick={() => { setOpen(false); setError(""); }} className="text-sm font-bold underline">Cancel</button>
      </div>
      <input type="hidden" name="kind" value={kind === "Nutrition" ? "NUTRITION" : "HABIT"} />
      <input
        name="name"
        required
        placeholder={`${kind} template name`}
        className="rounded-lg border border-field-stone px-3 py-2"
      />
      <input
        name="durationWeeks"
        type="number"
        min="1"
        defaultValue="8"
        aria-label="Duration in weeks"
        className="rounded-lg border border-field-stone px-3 py-2"
      />
      <input
        name="description"
        placeholder="Description"
        className="rounded-lg border border-field-stone px-3 py-2"
      />
      <div className="flex justify-end md:col-span-3">
        <button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Create template</button>
      </div>
      {error && <p className="text-sm text-red-700 md:col-span-3">{error}</p>}
    </form>
  );
}
