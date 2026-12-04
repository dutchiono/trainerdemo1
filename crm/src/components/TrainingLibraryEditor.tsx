"use client";

import { useState } from "react";

type Reference = { type: "SESSION_FOCUS" | "INTENSITY"; name: string; intent: string; purpose: string };
type Exercise = {
  name: string;
  focus: string;
  role: string;
  subcategory: string;
  notes: string;
  cues: string;
  intent: string;
  defaultRest: string;
  defaultIntensity: string;
  defaultTarget: string;
  videoUrl: string;
};

const input = "rounded-lg border border-[#ccd6cd] bg-white px-3 py-2";
const emptyExercise: Exercise = { name: "", focus: "Full Body", role: "Secondary", subcategory: "", notes: "", cues: "", intent: "", defaultRest: "", defaultIntensity: "", defaultTarget: "", videoUrl: "" };

export function TrainingLibraryEditor({ initialReferences, initialExercises }: { initialReferences: Reference[]; initialExercises: Exercise[] }) {
  const [references, setReferences] = useState(initialReferences);
  const [exercises, setExercises] = useState(initialExercises);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "video" | "defaults">("all");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setSaving(true); setMessage("");
    const response = await fetch("/api/training-library", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ references, exercises, pushToCopy: true }) });
    const result = await response.json() as { error?: string; sheetSync?: { synced: boolean; rowsWritten?: number; warning?: string } };
    if (!response.ok) {
      setMessage(result.error || "Could not save training library");
    } else if (result.sheetSync?.synced) {
      setMessage(`Saved to app and pushed ${result.sheetSync.rowsWritten} exercises to Copy sheet.`);
    } else if (result.sheetSync?.warning) {
      setMessage(`Saved to app. Copy sheet sync skipped: ${result.sheetSync.warning}`);
    } else {
      setMessage("Training library saved.");
    }
    setSaving(false);
  }

  function updateExercise(index: number, patch: Partial<Exercise>) {
    setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  const referenceTable = (type: Reference["type"], title: string) => {
    const visible = references.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.type === type);
    return <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white">
      <div className="flex items-center justify-between border-b border-[#dce4dc] bg-[#f7f9f7] p-4">
        <h2 className="font-black">{title}</h2>
        <button type="button" onClick={() => setReferences((current) => [...current, { type, name: "", intent: "", purpose: "" }])} className="rounded-lg border border-[#91a494] px-3 py-2 text-sm font-bold">Add row</button>
      </div>
      <div className="divide-y divide-[#edf1ed]">{visible.map(({ entry, index }) => <div key={`${type}:${index}`} className="grid gap-3 p-4 lg:grid-cols-[150px_1fr_220px_auto]">
        <input aria-label={`${title} name`} value={entry.name} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} placeholder="Name" className={input} />
        <textarea aria-label={`${entry.name || title} intent`} value={entry.intent} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, intent: event.target.value } : item))} placeholder="Definition / intent" className={`${input} min-h-20`} />
        <textarea aria-label={`${entry.name || title} purpose`} value={entry.purpose} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, purpose: event.target.value } : item))} placeholder="Purpose populated in programs" className={`${input} min-h-20`} />
        <button type="button" onClick={() => setReferences((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="self-start rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove</button>
      </div>)}</div>
    </section>;
  };

  return <div className="space-y-7">
    <div className="grid gap-5 xl:grid-cols-2">{referenceTable("SESSION_FOCUS", "Focus of sessions")}{referenceTable("INTENSITY", "Intensity reference")}</div>
    <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4dc] bg-[#f7f9f7] p-4">
        <div>
          <h2 className="font-black">Exercise library ({exercises.length})</h2>
          <p className="text-sm text-[#667068]">These values populate automatically in programs and push to our Copy sheet on save.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter exercises…"
            className={`${input} w-52 text-sm`}
          />
          <select
            aria-label="Filter exercises"
            value={filter}
            onChange={(event) => setFilter(event.target.value as "all" | "video" | "defaults")}
            className={`${input} text-sm font-semibold`}
          >
            <option value="all">All ({exercises.length})</option>
            <option value="video">Has video ({exercises.filter((e) => e.videoUrl).length})</option>
            <option value="defaults">Has defaults ({exercises.filter((e) => e.cues || e.intent || e.defaultRest || e.defaultIntensity || e.defaultTarget).length})</option>
          </select>
          <button type="button" onClick={() => setExercises((current) => [{ ...emptyExercise }, ...current])} className="rounded-lg border border-[#91a494] bg-white px-3 py-2 text-sm font-bold">Add exercise</button>
        </div>
      </div>
      <div className="divide-y divide-[#edf1ed]">{exercises
        .map((exercise, index) => ({ exercise, index }))
        .filter(({ exercise }) => {
          if (filter === "video" && !exercise.videoUrl) return false;
          if (filter === "defaults" && !(exercise.cues || exercise.intent || exercise.defaultRest || exercise.defaultIntensity || exercise.defaultTarget)) return false;
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return exercise.name.toLowerCase().includes(q) || exercise.focus.toLowerCase().includes(q) || exercise.role.toLowerCase().includes(q) || exercise.subcategory.toLowerCase().includes(q);
        })
        .map(({ exercise, index }) => <details key={`${exercise.name}:${exercise.focus}:${exercise.role}:${index}`} className="group p-4" open={index === 0 && !exercise.name}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{exercise.name || `Exercise ${index + 1}`}</strong>
            <span className="text-sm text-[#667068]">{exercise.focus} · {exercise.role}{exercise.subcategory ? ` · ${exercise.subcategory}` : ""}</span>
            {exercise.videoUrl && <span className="rounded-full bg-[#e7f4de] px-2 py-0.5 text-[11px] font-bold text-[#274b16]">Video</span>}
            {(exercise.cues || exercise.intent || exercise.defaultRest) && <span className="rounded-full bg-[#eef3ee] px-2 py-0.5 text-[11px] font-bold text-[#47584c]">Defaults</span>}
          </div>
          <span className="shrink-0 text-sm font-bold text-[#47742c]">Edit defaults</span>
        </summary>
        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-sm font-bold">Exercise<input value={exercise.name} onChange={(event) => updateExercise(index, { name: event.target.value })} className={input} /></label>
          <label className="grid gap-1 text-sm font-bold">Focus<input value={exercise.focus} onChange={(event) => updateExercise(index, { focus: event.target.value })} className={input} /></label>
          <label className="grid gap-1 text-sm font-bold">Role<input value={exercise.role} onChange={(event) => updateExercise(index, { role: event.target.value })} className={input} /></label>
          <label className="grid gap-1 text-sm font-bold">Subcategory<input value={exercise.subcategory} onChange={(event) => updateExercise(index, { subcategory: event.target.value })} className={input} /></label>
          <label className="grid gap-1 text-sm font-bold md:col-span-2">Source notes<textarea value={exercise.notes} onChange={(event) => updateExercise(index, { notes: event.target.value })} className={`${input} min-h-20`} /></label>
          <label className="grid gap-1 text-sm font-bold md:col-span-2">Demo video URL<input value={exercise.videoUrl} onChange={(event) => updateExercise(index, { videoUrl: event.target.value })} placeholder="https://youtube.com/..." className={input} /></label>
          <label className="grid gap-1 text-sm font-bold md:col-span-2">Default cues<textarea value={exercise.cues} onChange={(event) => updateExercise(index, { cues: event.target.value })} className={`${input} min-h-24`} /></label>
          <label className="grid gap-1 text-sm font-bold md:col-span-2">Default intent<textarea value={exercise.intent} onChange={(event) => updateExercise(index, { intent: event.target.value })} className={`${input} min-h-24`} /></label>
          <label className="grid gap-1 text-sm font-bold">Default rest<input value={exercise.defaultRest} onChange={(event) => updateExercise(index, { defaultRest: event.target.value })} placeholder="60 seconds" className={input} /></label>
          <label className="grid gap-1 text-sm font-bold">Default intensity<input value={exercise.defaultIntensity} onChange={(event) => updateExercise(index, { defaultIntensity: event.target.value })} placeholder="Build" className={input} /></label>
          <label className="grid gap-1 text-sm font-bold md:col-span-2">Default target<input value={exercise.defaultTarget} onChange={(event) => updateExercise(index, { defaultTarget: event.target.value })} placeholder="RIR 2 / RPE 7 / weight" className={input} /></label>
          <button type="button" onClick={() => setExercises((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="justify-self-start rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove exercise</button>
        </div>
      </details>)}</div>
    </section>
    <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#b8d5a4] bg-[#edf6e7] p-4 shadow-lg">{message && <p role="status" className="mr-auto text-sm font-bold">{message}</p>}<span className="text-sm text-[#536057]">Defaults are copied into new program revisions; old workout history stays unchanged.</span><button type="button" disabled={saving} onClick={save} className="rounded-lg bg-[#172019] px-5 py-3 font-black text-white disabled:opacity-60">{saving ? "Saving…" : "Save training library"}</button></div>
  </div>;
}
