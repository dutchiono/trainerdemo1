"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Item = {
  key: string;
  section: string;
  title: string;
  owner: string;
  href: string;
  detail: string;
  needs: string;
  steps: readonly string[];
  doneWhen: string;
  checked: boolean;
  notes: string;
};
type LiveCheck = { label: string; status: "READY" | "ACTION" | "BLOCKED"; detail: string; href: string };

const statusStyle = {
  READY: "bg-emerald-100 text-emerald-800",
  ACTION: "bg-amber-100 text-amber-900",
  BLOCKED: "bg-red-100 text-red-800",
};

const launchLinks = [
  { label: "Domain", href: "#domain" },
  { label: "Stripe + billing", href: "/billing" },
  { label: "Edit onboarding", href: "/onboarding/setup" },
  { label: "Test client flow", href: "/onboarding" },
  { label: "Programs", href: "/programs" },
  { label: "Nutrition", href: "/clients" },
  { label: "Sheet sync", href: "/data-sync" },
  { label: "Accounts", href: "/team" },
  { label: "Staging app", href: "https://jontrainer-staging.miono.live" },
  { label: "Builder guide", href: "/builder" },
];

export function LaunchChecklist({ initialItems, liveChecks }: { initialItems: Item[]; liveChecks: LiveCheck[] }) {
  const [items, setItems] = useState(initialItems);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const sections = useMemo(() => [...new Set(items.map((item) => item.section))], [items]);
  const complete = items.filter((item) => item.checked).length;
  const readyChecks = liveChecks.filter((check) => check.status === "READY").length;
  const percent = Math.round((complete / items.length) * 100);

  async function save(item: Item, patch: Partial<Item>) {
    const next = { ...item, ...patch };
    setItems((current) => current.map((entry) => entry.key === item.key ? next : entry));
    setSaving(item.key);
    const response = await fetch("/api/launch-checklist", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: next.key, checked: next.checked, notes: next.notes, owner: next.owner }),
    });
    const result = await response.json() as { error?: string };
    setSaving(null);
    setMessage(response.ok ? `${next.title} saved` : result.error || "Could not save");
  }

  return <div className="space-y-4">
    <section className="border-y border-field-stone/50 py-3" aria-label="Launch progress">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <strong className="text-xl text-field-forest">{complete}/{items.length} complete</strong>
        <span className="text-field-muted">{readyChecks}/{liveChecks.length} system checks ready</span>
        <span className="text-field-muted">{percent}% total</span>
        <div className="h-1.5 min-w-40 flex-1 overflow-hidden rounded-full bg-field-line">
          <div className="h-full bg-field-forest transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>
    </section>

    <nav aria-label="Launch workspace links" className="border-y border-field-line bg-field-mist px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <strong className="mr-2 text-sm">Launch workspace</strong>
        {launchLinks.map((link) => <Link key={link.label} href={link.href} className="border-r border-field-stone pr-2 text-xs font-bold underline-offset-4 hover:underline last:border-r-0">{link.label}</Link>)}
      </div>
      <p className="mt-1 text-xs text-field-muted">Send Jon this page only. Every launch tool and instruction opens from here.</p>
    </nav>

    <section className="overflow-hidden border border-field-line bg-white">
      <div className="hidden grid-cols-[86px_minmax(140px,220px)_1fr_54px] border-b border-field-line bg-field-mist px-3 py-2 text-[11px] font-black uppercase tracking-[.1em] text-field-muted md:grid">
        <span>Status</span><span>System check</span><span>Current result</span><span />
      </div>
      <div className="divide-y divide-[#E7E4DC]">
        {liveChecks.map((check) => <Link key={check.label} href={check.href} className="grid grid-cols-[76px_1fr_44px] items-center px-3 py-2 text-sm hover:bg-field-mist md:grid-cols-[86px_minmax(140px,220px)_1fr_54px]">
          <span className={`w-fit rounded px-1.5 py-0.5 text-[10px] font-black ${statusStyle[check.status]}`}>{check.status}</span>
          <span className="min-w-0"><strong className="block truncate">{check.label}</strong><small className="block truncate text-field-muted md:hidden">{check.detail}</small></span>
          <span className="hidden truncate pr-3 text-field-muted md:block" title={check.detail}>{check.detail}</span>
          <span className="text-right text-xs font-bold">Open</span>
        </Link>)}
      </div>
    </section>

    <aside id="domain" className="border-l-4 border-field-forest bg-field-mist px-4 py-3 text-sm text-field-support-ink">
      <strong className="text-field-forest">Domain, in plain English:</strong> it is the permanent address Jon owns. The app currently uses <strong>jontrainer.miono.live</strong>. Jon buys a name such as <strong>businessname.com</strong> in his own registrar account; Miono connects the app, HTTPS, and email. A normal .com is usually about <strong>$10–$15 total per year</strong>, but the registrar&apos;s checkout total is the real price.
    </aside>

    <section className="overflow-hidden border border-field-line bg-white">
      {sections.map((section) => <div key={section} id={section.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}>
        <div className="border-y border-field-line bg-field-forest px-3 py-2 text-xs font-black uppercase tracking-[.13em] text-field-mist first:border-t-0">{section}</div>
        <div className="divide-y divide-[#E7E4DC]">
          {items.filter((item) => item.section === section).map((item) => <article key={item.key} className={item.checked ? "bg-field-mist" : "bg-white"}>
            <div className="grid grid-cols-[24px_minmax(0,1fr)_82px] items-center gap-2 px-3 py-2.5 md:grid-cols-[28px_minmax(0,1fr)_96px_70px]">
              <input aria-label={`Complete ${item.title}`} type="checkbox" checked={item.checked} onChange={(event) => void save(item, { checked: event.target.checked })} className="size-4 accent-field-forest" />
              <div className="min-w-0">
                <strong className={`block truncate text-sm ${item.checked ? "text-field-muted line-through" : "text-field-forest"}`}>{item.title}</strong>
                <p className="truncate text-xs text-field-muted" title={item.detail}>{item.detail}</p>
              </div>
              <select aria-label={`Owner for ${item.title}`} value={item.owner} onChange={(event) => void save(item, { owner: event.target.value })} className="h-8 border border-field-line bg-white px-1.5 text-xs font-bold">
                <option>Jon</option><option>Together</option><option>Miono</option>
              </select>
              <Link href={item.href} className="hidden text-right text-xs font-bold underline underline-offset-4 md:block">Open page</Link>
            </div>
            <details className="group border-t border-field-line/70 bg-field-mist px-3 py-2 open:pb-4">
              <summary className="cursor-pointer list-none text-xs font-black text-field-support-ink marker:hidden">
                <span className="group-open:hidden">Exact instructions +</span><span className="hidden group-open:inline">Hide instructions −</span>
              </summary>
              <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(220px,1fr)]">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.1em] text-field-muted">What is needed</p>
                  <p className="mt-1 text-sm text-field-forest">{item.needs}</p>
                  <p className="mt-3 text-[11px] font-black uppercase tracking-[.1em] text-field-muted">Do this</p>
                  <ol className="mt-1 space-y-1.5 text-sm text-field-forest">
                    {item.steps.map((step, index) => <li key={step} className="grid grid-cols-[20px_1fr] gap-1"><strong>{index + 1}.</strong><span>{step}</span></li>)}
                  </ol>
                  <p className="mt-3 border-l-2 border-emerald-600 pl-2 text-sm"><strong>Done when:</strong> {item.doneWhen}</p>
                  <Link href={item.href} className="mt-3 inline-block text-sm font-bold underline underline-offset-4 md:hidden">Open related page</Link>
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase tracking-[.1em] text-field-muted" htmlFor={`notes-${item.key}`}>Decision, result, or blocker</label>
                  <textarea id={`notes-${item.key}`} value={item.notes} onChange={(event) => setItems((current) => current.map((entry) => entry.key === item.key ? { ...entry, notes: event.target.value } : entry))} onBlur={() => void save(items.find((entry) => entry.key === item.key) || item, {})} placeholder="Record the actual domain, price, decision, test result, or blocker here." className="mt-1 min-h-24 w-full border border-field-line bg-white px-3 py-2 text-sm" />
                  <p className="mt-1 text-xs text-field-muted">{saving === item.key ? "Saving…" : "Saved when you leave this field."}</p>
                </div>
              </div>
            </details>
          </article>)}
        </div>
      </div>)}
    </section>
    <p role="status" className="min-h-5 text-xs font-bold text-field-muted">{message}</p>
  </div>;
}
