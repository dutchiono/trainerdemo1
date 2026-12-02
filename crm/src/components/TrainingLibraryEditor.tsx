"use client";

import { useState } from "react";

type Reference = { type: "SESSION_FOCUS" | "INTENSITY"; name: string; intent: string; purpose: string };
type Exercise = { name: string; focus: string; role: string; subcategory: string; videoUrl: string };

const input = "rounded-lg border border-[#ccd6cd] bg-white px-3 py-2";

export function TrainingLibraryEditor({ initialReferences, initialExercises }: { initialReferences: Reference[]; initialExercises: Exercise[] }) {
  const [references, setReferences] = useState(initialReferences);
  const [exercises, setExercises] = useState(initialExercises);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setSaving(true); setMessage("");
    const response = await fetch("/api/training-library", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ references, exercises }) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Training library saved." : result.error || "Could not save training library");
    setSaving(false);
  }

  const referenceTable = (type: Reference["type"], title: string) => {
    const visible = references.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.type === type);
    return <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="flex items-center justify-between border-b border-[#dce4dc] bg-[#f7f9f7] p-4"><h2 className="font-black">{title}</h2><button type="button" onClick={() => setReferences((current) => [...current, { type, name: "", intent: "", purpose: "" }])} className="rounded-lg border border-[#91a494] px-3 py-2 text-sm font-bold">Add row</button></div><div className="divide-y divide-[#edf1ed]">{visible.map(({ entry, index }) => <div key={`${type}:${index}`} className="grid gap-3 p-4 lg:grid-cols-[150px_1fr_220px_auto]"><input aria-label={`${title} name`} value={entry.name} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} placeholder="Name" className={input} /><textarea aria-label={`${entry.name || title} intent`} value={entry.intent} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, intent: event.target.value } : item))} placeholder="Intent" className={`${input} min-h-20`} /><textarea aria-label={`${entry.name || title} purpose`} value={entry.purpose} onChange={(event) => setReferences((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, purpose: event.target.value } : item))} placeholder="Purpose" className={`${input} min-h-20`} /><button type="button" onClick={() => setReferences((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="self-start rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove</button></div>)}</div></section>;
  };

  return <div className="space-y-7">
    <div className="grid gap-5 xl:grid-cols-2">{referenceTable("SESSION_FOCUS", "Focus of sessions")}{referenceTable("INTENSITY", "Intensity reference")}</div>
    <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4dc] bg-[#f7f9f7] p-4"><div><h2 className="font-black">Exercise library</h2><p className="text-sm text-[#667068]">Focus and role control which exercises appear in the program builder.</p></div><button type="button" onClick={() => setExercises((current) => [...current, { name: "", focus: "Full Body", role: "Secondary", subcategory: "", videoUrl: "" }])} className="rounded-lg border border-[#91a494] px-3 py-2 text-sm font-bold">Add exercise</button></div><div className="overflow-x-auto"><table className="w-full min-w-[1020px] text-left text-sm"><thead className="border-b border-[#dce4dc] text-xs uppercase text-[#69736b]"><tr><th className="p-4">Exercise</th><th>Focus</th><th>Role</th><th>Subcategory</th><th>Demo video URL</th><th></th></tr></thead><tbody>{exercises.map((exercise, index) => <tr key={`${exercise.name}:${exercise.focus}:${exercise.role}:${index}`} className="border-b border-[#edf1ed] last:border-0"><td className="p-3"><input aria-label={`Exercise ${index + 1} name`} value={exercise.name} onChange={(event) => setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} className={`${input} w-full`} /></td><td className="p-3"><input aria-label={`${exercise.name || `Exercise ${index + 1}`} focus`} value={exercise.focus} onChange={(event) => setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, focus: event.target.value } : item))} className={`${input} w-full`} /></td><td className="p-3"><input aria-label={`${exercise.name || `Exercise ${index + 1}`} role`} value={exercise.role} onChange={(event) => setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, role: event.target.value } : item))} className={`${input} w-full`} /></td><td className="p-3"><input aria-label={`${exercise.name || `Exercise ${index + 1}`} subcategory`} value={exercise.subcategory} onChange={(event) => setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, subcategory: event.target.value } : item))} className={`${input} w-full`} /></td><td className="p-3"><input aria-label={`${exercise.name || `Exercise ${index + 1}`} video URL`} value={exercise.videoUrl} onChange={(event) => setExercises((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, videoUrl: event.target.value } : item))} placeholder="https://youtube.com/..." className={`${input} w-full`} /></td><td className="p-3"><button type="button" onClick={() => setExercises((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg border border-red-200 px-3 py-2 font-bold text-red-700">Remove</button></td></tr>)}</tbody></table></div></section>
    <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#b8d5a4] bg-[#edf6e7] p-4 shadow-lg">{message && <p role="status" className="mr-auto text-sm font-bold">{message}</p>}<span className="text-sm text-[#536057]">Used by every workout program.</span><button type="button" disabled={saving} onClick={save} className="rounded-lg bg-[#172019] px-5 py-3 font-black text-white disabled:opacity-60">{saving ? "Saving…" : "Save training library"}</button></div>
  </div>;
}
