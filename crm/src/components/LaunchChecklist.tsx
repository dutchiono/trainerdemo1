"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Item = { key: string; section: string; title: string; owner: string; href: string; detail: string; checked: boolean; notes: string };
type LiveCheck = { label: string; status: "READY" | "ACTION" | "BLOCKED"; detail: string; href: string };

export function LaunchChecklist({ initialItems, liveChecks }: { initialItems: Item[]; liveChecks: LiveCheck[] }) {
  const [items, setItems] = useState(initialItems);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const sections = useMemo(() => [...new Set(items.map((item) => item.section))], [items]);
  const complete = items.filter((item) => item.checked).length;

  async function save(item: Item, patch: Partial<Item>) {
    const next = { ...item, ...patch };
    setItems((current) => current.map((entry) => entry.key === item.key ? next : entry));
    setSaving(item.key);
    const response = await fetch("/api/launch-checklist", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: next.key, checked: next.checked, notes: next.notes, owner: next.owner }) });
    const result = await response.json() as { error?: string };
    setSaving(null);
    setMessage(response.ok ? "Saved" : result.error || "Could not save");
  }

  return <div className="space-y-6">
    <section className="rounded-3xl bg-[#2A2926] p-6 text-[#EEF0EA]"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.18em] text-[#BDB2A1]">Launch progress</p><strong className="mt-2 block text-5xl font-black">{complete}/{items.length}</strong><p className="mt-1 text-sm text-[#EEF0EA]/70">manual steps complete</p></div><div className="min-w-[220px] flex-1 lg:max-w-xl"><div className="h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#EEF0EA]" style={{ width: `${Math.round((complete / items.length) * 100)}%` }} /></div><p className="mt-2 text-right text-sm text-[#EEF0EA]/70">{Math.round((complete / items.length) * 100)}%</p></div></div></section>

    <section className="rounded-2xl border border-[#D9D5CC] bg-white"><div className="border-b border-[#E7E4DC] p-5"><h2 className="text-xl font-black">Live system checks</h2><p className="text-sm text-[#6B665E]">These update from the server automatically. They are not manual checkboxes.</p></div><div className="divide-y divide-[#E7E4DC]">{liveChecks.map((check) => <Link key={check.label} href={check.href} className="grid gap-2 p-4 transition hover:bg-[#F6F6F2] md:grid-cols-[150px_1fr_auto]"><span className={`w-fit rounded-full px-2.5 py-1 text-xs font-black ${check.status === "READY" ? "bg-emerald-100 text-emerald-800" : check.status === "BLOCKED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{check.status}</span><span><strong className="block text-[#2A2926]">{check.label}</strong><small className="text-[#6B665E]">{check.detail}</small></span><span className="text-sm font-bold text-[#2A2926]">Open →</span></Link>)}</div></section>

    <section id="domain" className="rounded-2xl border border-[#D9D5CC] bg-[#F6F6F2] p-5"><p className="text-xs font-black uppercase tracking-[.16em] text-[#6B665E]">What is a domain?</p><h2 className="mt-2 text-2xl font-black">It is the business&apos;s permanent web address.</h2><p className="mt-2 max-w-3xl text-[#524E48]">Right now the app lives at <strong>jontrainer.miono.live</strong>. A domain changes that to something Jon owns, such as <strong>businessname.com</strong>, and makes addresses such as <strong>jon@businessname.com</strong> possible. Jon should buy it in his own registrar account. Miono then connects it to the already-live app.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><div><strong className="block">Typical .com</strong><span className="text-sm text-[#6B665E]">About $10–$15/year</span></div><div><strong className="block">Jon owns it</strong><span className="text-sm text-[#6B665E]">Use his email and payment method</span></div><div><strong className="block">Miono connects it</strong><span className="text-sm text-[#6B665E]">DNS, HTTPS, app, and email records</span></div></div></section>

    {sections.map((section) => <section key={section} className="rounded-2xl border border-[#D9D5CC] bg-white"><div className="border-b border-[#E7E4DC] p-5"><h2 className="text-xl font-black">{section}</h2></div><div className="divide-y divide-[#E7E4DC]">{items.filter((item) => item.section === section).map((item) => <article key={item.key} className="grid gap-3 p-4 md:grid-cols-[32px_1fr_130px]">
      <input aria-label={`Complete ${item.title}`} type="checkbox" checked={item.checked} onChange={(event) => void save(item, { checked: event.target.checked })} className="mt-1 size-5 accent-[#2A2926]" />
      <div><div className="flex flex-wrap items-start justify-between gap-2"><div><strong className={item.checked ? "text-[#6B665E] line-through" : "text-[#2A2926]"}>{item.title}</strong><p className="mt-1 text-sm text-[#6B665E]">{item.detail}</p></div><Link href={item.href} className="text-sm font-bold underline underline-offset-4">Open</Link></div><textarea value={item.notes} onChange={(event) => setItems((current) => current.map((entry) => entry.key === item.key ? { ...entry, notes: event.target.value } : entry))} onBlur={() => void save(items.find((entry) => entry.key === item.key) || item, {})} placeholder="Notes, decision, or blocker" className="mt-3 min-h-16 w-full rounded-lg border border-[#D9D5CC] px-3 py-2 text-sm" /></div>
      <label className="grid content-start gap-1 text-xs font-bold">Owner<select value={item.owner} onChange={(event) => void save(item, { owner: event.target.value })} className="rounded-lg border border-[#D9D5CC] bg-white px-2 py-2 text-sm"><option>Jon</option><option>Together</option><option>Miono</option></select>{saving === item.key && <span className="text-[#6B665E]">Saving…</span>}</label>
    </article>)}</div></section>)}
    <p role="status" className="text-sm font-bold text-[#6B665E]">{message}</p>
  </div>;
}
