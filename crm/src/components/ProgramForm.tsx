"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function ProgramForm({ kind = "Program" }: { kind?: "Nutrition" | "Habit" | "Program" }) {
  const router = useRouter();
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
    router.refresh();
  }
  return (
    <form
      onSubmit={submit}
      className="mb-6 grid gap-3 rounded-2xl border border-[#D9D5CC] bg-white p-5 md:grid-cols-[1fr_120px_2fr_auto]"
    >
      <input
        name="name"
        required
        placeholder={`${kind} template name`}
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
      />
      <input
        name="durationWeeks"
        type="number"
        min="1"
        defaultValue="8"
        aria-label="Duration in weeks"
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
      />
      <input
        name="description"
        placeholder="Description"
        className="rounded-lg border border-[#C7C0B3] px-3 py-2"
      />
      <button className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white">
        Create {kind.toLowerCase()} template
      </button>
      {error && <p className="text-sm text-red-700 md:col-span-4">{error}</p>}
    </form>
  );
}
