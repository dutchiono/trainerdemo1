"use client";

import { useState } from "react";
import type { OnboardingTemplateContent } from "@/data/onboarding-template";

const input = "rounded-lg border border-[#ccd6cd] bg-white px-3 py-2";

export function OnboardingTemplateEditor({ initial }: { initial: OnboardingTemplateContent }) {
  const [content, setContent] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setSaving(true); setMessage("");
    const response = await fetch("/api/onboarding/setup", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(content) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Onboarding setup saved." : result.error || "Could not save onboarding setup");
    setSaving(false);
  }

  return <div className="space-y-6">
    <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="border-b border-[#dce4dc] bg-[#f7f9f7] p-4"><h2 className="font-black">Coach commitments</h2><p className="text-sm text-[#667068]">Shown to every athlete during onboarding.</p></div><div className="divide-y divide-[#edf1ed]">{content.coachCommitments.map((item, index) => <div key={index} className="flex gap-3 p-4"><textarea aria-label={`Coach commitment ${index + 1}`} value={item} onChange={(event) => setContent((current) => ({ ...current, coachCommitments: current.coachCommitments.map((entry, itemIndex) => itemIndex === index ? event.target.value : entry) }))} className={`${input} min-h-20 flex-1`} /><button type="button" onClick={() => setContent((current) => ({ ...current, coachCommitments: current.coachCommitments.filter((_, itemIndex) => itemIndex !== index) }))} className="self-start rounded-lg border border-red-200 px-3 py-2 font-bold text-red-700">Remove</button></div>)}</div><div className="border-t border-[#dce4dc] p-4"><button type="button" onClick={() => setContent((current) => ({ ...current, coachCommitments: [...current.coachCommitments, ""] }))} className="rounded-lg border border-[#91a494] px-3 py-2 font-bold">Add commitment</button></div></section>
    <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="border-b border-[#dce4dc] bg-[#f7f9f7] p-4"><h2 className="font-black">Athlete commitments</h2><p className="text-sm text-[#667068]">The five required acknowledgements shared by every client.</p></div><div className="divide-y divide-[#edf1ed]">{content.athleteCommitments.map((item, index) => <label key={item.key} className="grid gap-2 p-4"><span className="text-sm font-bold uppercase text-[#667068]">{item.key.replace("Acknowledged", "")}</span><textarea value={item.label} onChange={(event) => setContent((current) => ({ ...current, athleteCommitments: current.athleteCommitments.map((entry, itemIndex) => itemIndex === index ? { ...entry, label: event.target.value } : entry) }))} className={`${input} min-h-20`} /></label>)}</div></section>
    <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="border-b border-[#dce4dc] bg-[#f7f9f7] p-4"><h2 className="font-black">Weekly check-in prompts</h2><p className="text-sm text-[#667068]">These labels are reused for every weekly record. Average weight remains first.</p></div><div className="divide-y divide-[#edf1ed]">{content.checkInPrompts.map((item, index) => <div key={item.key} className="grid gap-3 p-4 md:grid-cols-[56px_1fr_1fr]"><strong className="grid size-10 place-items-center rounded-full bg-[#e5f5d9] text-[#315f20]">{index + 1}</strong><label className="grid gap-1 text-sm font-bold">Question<input value={item.title} onChange={(event) => setContent((current) => ({ ...current, checkInPrompts: current.checkInPrompts.map((entry, itemIndex) => itemIndex === index ? { ...entry, title: event.target.value } : entry) }))} className={input} /></label><label className="grid gap-1 text-sm font-bold">Help text<input value={item.hint} onChange={(event) => setContent((current) => ({ ...current, checkInPrompts: current.checkInPrompts.map((entry, itemIndex) => itemIndex === index ? { ...entry, hint: event.target.value } : entry) }))} className={input} /></label></div>)}</div></section>
    <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#b8d5a4] bg-[#edf6e7] p-4 shadow-lg">{message && <p role="status" className="mr-auto text-sm font-bold">{message}</p>}<span className="text-sm text-[#536057]">Referenced by every client onboarding and weekly check-in.</span><button type="button" onClick={save} disabled={saving} className="rounded-lg bg-[#172019] px-5 py-3 font-black text-white disabled:opacity-60">{saving ? "Saving…" : "Save onboarding setup"}</button></div>
  </div>;
}
