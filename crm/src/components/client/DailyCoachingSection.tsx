"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { feedback } from "@/lib/tactile";
import { validDailyActual, currentDailyEntry, type DailyItem, type DailyEntry, type DailyStatus, type DailyHistoryEntry } from "@/lib/daily-coaching";

function EntryRow({ item, entry: savedEntry, dayKey, canLog, onSaved }: { item: DailyItem; entry?: DailyEntry; dayKey: string; canLog: boolean; onSaved: (entry: DailyEntry) => void }) {
  const entry=currentDailyEntry(item,savedEntry);
  const priorEntry=savedEntry&&!entry?savedEntry:undefined;
  const [actual, setActual] = useState(entry?.actual ?? "");
  const [status, setStatus] = useState<DailyStatus>(entry?.status ?? "PENDING");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = actual !== (entry?.actual ?? "") || status !== (entry?.status ?? "PENDING");

  async function save(nextStatus: DailyStatus = status) {
    const nextActual = nextStatus === "SKIPPED" ? "" : actual.trim();
    if (item.unit && !validDailyActual(item, nextStatus, nextActual)) {
      setError("Enter a number from 0 to 100,000, with up to two decimal places.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/daily-coaching", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        dayKey, itemKey: item.key, status: nextStatus, actual: nextActual,
        expectedTarget: item.target, expectedTitle: item.title, expectedAssignmentId: item.assignmentId,
      }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save.");
      onSaved(result);
      setActual(result.actual ?? "");
      setStatus(result.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="py-4">
      <div className="flex justify-between gap-3">
        <div>
          <strong className="block text-sm text-[var(--c-ink)]">{item.title}</strong>
          {item.target && <p className="text-sm text-[var(--c-muted)]">Target: {item.target}</p>}
          {item.instructions && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--c-ink)]">{item.instructions}</p>}
        </div>
        <span className="shrink-0 text-xs font-semibold text-[var(--c-muted)]">{entry?.status === "SKIPPED" ? "Skipped" : item.unit ? (entry?.actual != null ? "Logged" : "Not logged") : entry?.status === "COMPLETED" ? "Done" : entry?.actual != null ? "Logged" : "To do"}</span>
      </div>
      {priorEntry && <p className="mt-2 rounded-lg bg-[var(--c-surface-muted)] p-2 text-xs text-[var(--c-muted)]">Earlier log: {priorEntry.target ? "Target: "+priorEntry.target+" · " : ""}{priorEntry.actual!=null ? "Actual: "+priorEntry.actual+(item.unit?" "+item.unit:"")+" · " : ""}{priorEntry.status==="COMPLETED"?"Done":priorEntry.status==="SKIPPED"?"Skipped":"In progress"}. The current target is not logged yet.</p>}
      {canLog && item.unit ? (
        <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void save("COMPLETED"); }}>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-32 flex-1 text-xs font-semibold text-[var(--c-muted)]">
              Actual ({item.unit})
              <input value={actual} onChange={(event) => setActual(event.target.value)} disabled={saving} inputMode="decimal" maxLength={200} className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--c-border)] bg-[var(--c-bg)] p-3 text-base text-[var(--c-ink)]" />
            </label>
            <button type="submit" disabled={saving || !actual.trim() || (!dirty && entry?.status === "COMPLETED")} className="min-h-11 rounded-full bg-[var(--c-ink)] px-5 py-3 text-sm font-bold text-[var(--c-bg)] disabled:opacity-40">{saving ? "Saving…" : entry?.actual == null ? "Log amount" : "Save amount"}</button>
            <button type="button" onClick={() => { void save("SKIPPED"); }} disabled={saving || entry?.status === "SKIPPED"} className="min-h-11 px-3 text-sm font-bold text-[var(--c-muted)] disabled:opacity-40">{entry?.actual == null ? "Skip" : "Mark skipped"}</button>
          </div>
          {error && <p role="alert" className="text-sm text-[var(--c-warn-ink)]">{error}</p>}
          {!dirty && entry && <p role="status" className="text-xs text-[var(--c-muted)]">{entry.actual == null ? "Saved as skipped" : "Saved amount: " + entry.actual + " " + item.unit}</p>}
        </form>
      ) : canLog ? (
        <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label className="block text-xs font-semibold text-[var(--c-muted)]">
            {item.unit ? "Actual (" + item.unit + ")" : "Actual or note (optional)"}
            <input value={actual} onChange={(event) => setActual(event.target.value)} disabled={saving || status === "SKIPPED"} inputMode={item.unit ? "decimal" : "text"} maxLength={200} className="mt-1 block w-full rounded-xl border border-[var(--c-border)] bg-[var(--c-bg)] p-3 text-base text-[var(--c-ink)]" />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs font-semibold text-[var(--c-muted)]">
              Status
              <select aria-label="Status" value={status} disabled={saving} onChange={(event) => { const next = event.target.value as DailyStatus; setStatus(next); if (next === "SKIPPED") setActual(""); }} className="mt-1 block w-full rounded-xl border border-[var(--c-border)] bg-[var(--c-bg)] p-3 text-sm text-[var(--c-ink)]">
                <option value="PENDING">In progress / to do</option>
                <option value="COMPLETED">Done</option>
                <option value="SKIPPED">Skipped</option>
              </select>
            </label>
            <button type="submit" disabled={saving || !dirty} className="min-h-11 rounded-full bg-[var(--c-ink)] px-5 py-3 text-sm font-bold text-[var(--c-bg)] disabled:opacity-40">{saving ? "Saving…" : "Save"}</button>
          </div>
          {error && <p role="alert" className="text-sm text-[var(--c-warn-ink)]">{error}</p>}
          {!dirty && entry && <p role="status" className="text-xs text-[var(--c-muted)]">Saved</p>}
        </form>
      ) : entry?.actual != null ? <p className="mt-2 text-sm text-[var(--c-ink)]">Actual: {entry.actual}{item.unit ? " " + item.unit : ""}</p> : null}
    </li>
  );
}

export function DailyCoachingSection({ plan, initialEntries, history, dayKey, canLog, kindFilter, privacyOff = false }: { plan: { items: DailyItem[]; schedule: string[] }; initialEntries: Record<string, DailyEntry>; history: DailyHistoryEntry[]; dayKey: string; canLog: boolean; kindFilter?: DailyItem["kind"]; privacyOff?: boolean }) {
  const detailsId = useId();
  const [open, setOpen] = useState(Boolean(kindFilter));
  const [entries, setEntries] = useState(initialEntries);
  const [visited, setVisited] = useState(Boolean(kindFilter));
  const historyDays = [...new Set(history.map((row) => row.dayKey))];
  const completed = plan.items.filter((item) => currentDailyEntry(item,entries[item.key])?.status === "COMPLETED").length;
  const skipped = plan.items.filter((item) => currentDailyEntry(item,entries[item.key])?.status === "SKIPPED").length;
  const started = plan.items.some((item) => currentDailyEntry(item,entries[item.key]) != null);
  const finished = plan.items.length > 0 && completed + skipped === plan.items.length;
  return (
    <section className="rise-in" style={{ animationDelay: "180ms" }}>
      <h2 className="text-[26px] font-bold tracking-tight text-[var(--c-ink)]">{kindFilter === "NUTRITION" ? "Today’s nutrition" : kindFilter === "HABIT" ? "Today’s habits" : "Nutrition & habits"}</h2>
      {privacyOff && <p className="mt-2 text-sm text-[var(--c-muted)]">Optional daily logging is off. <Link href="/profile#privacy" className="font-bold underline">Privacy settings</Link></p>}
      <p className="mt-2 text-sm text-[var(--c-muted)]" aria-live="polite">
        {plan.items.length ? completed + " of " + plan.items.length + " " + (kindFilter === "NUTRITION" ? "logged or done" : "done") + (skipped ? " · " + skipped + " skipped" : "") : plan.schedule.length ? "Daily nutrition timing" : "No nutrition or habits assigned today."}
      </p>
      {plan.items.length > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--c-surface-muted)]"><div className="h-full rounded-full bg-[var(--c-ink)]" style={{ width: (completed / plan.items.length * 100) + "%" }} /></div>}
      {!kindFilter && (plan.items.length > 0 || plan.schedule.length > 0) && (
        <button type="button" aria-expanded={open} aria-controls={detailsId} onClick={() => { feedback("select"); setVisited(true); setOpen((value) => !value); }} data-no-tactile className="mt-4 flex h-[68px] w-full items-center justify-between rounded-[26px] bg-[var(--c-ink)] px-7 text-[var(--c-bg)] shadow-[0_18px_40px_-12px_rgba(42,41,38,0.55)]">
          <span className="text-lg font-semibold tracking-tight">{open ? "Hide today's plan" : finished || !canLog || !plan.items.length ? "View today's plan" : started ? "Resume today's plan" : "Start today's plan"}</span>
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-[var(--c-bg)]/15">{open ? "−" : "+"}</span>
        </button>
      )}
      {historyDays.length > 0 && (
        <details className="mt-3 rounded-2xl bg-[var(--c-surface)] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--c-ink)]">Recent daily history</summary>
          <p className="mt-2 text-xs text-[var(--c-muted)]">Saved entries from up to 300 recent revisions. Unlogged items are not counted.</p>
          {historyDays.map((day) => (
            <details key={day} className="mt-3 border-t border-[var(--c-border)] pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-[var(--c-ink)]">{day} · {history.filter((row) => row.dayKey === day && row.status === "COMPLETED").length} done</summary>
              <ul className="mt-2 divide-y divide-[var(--c-border)]">
                {history.filter((row) => row.dayKey === day).map((row) => (
                  <li key={row.itemKey} className="py-2 text-sm text-[var(--c-ink)]">
                    <strong>{row.title}</strong>
                    <span className="block text-xs text-[var(--c-muted)]">{row.target ? "Target: " + row.target + " · " : ""}{row.actual != null ? "Actual: " + row.actual + " · " : ""}{row.status === "COMPLETED" ? "Done" : row.status === "SKIPPED" ? "Skipped" : "In progress"}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </details>
      )}
      {visited && (
        <div id={detailsId} hidden={!open} className="mt-3 space-y-3">
          {!canLog && !privacyOff && <p className="text-xs text-[var(--c-muted)]">Trainer preview · read only</p>}
          {(kindFilter ? [kindFilter] : (["NUTRITION", "HABIT"] as const)).map((kind) => {
            const items = plan.items.filter((item) => item.kind === kind);
            return (
              <section key={kind} className="rounded-3xl bg-[var(--c-surface)] p-5">
                {!kindFilter && <h3 className="text-base font-bold text-[var(--c-ink)]">{kind === "NUTRITION" ? "Nutrition" : "Habits"}</h3>}
                {kind === "NUTRITION" && plan.schedule.length > 0 && <ul className="mt-3 space-y-2 text-sm text-[var(--c-ink)]">{plan.schedule.map((item, index) => <li key={index}>{item}</li>)}</ul>}
                {!items.length && <p className="mt-2 text-sm text-[var(--c-muted)]">No trackable items assigned today.</p>}
                <ul className="divide-y divide-[var(--c-border)]">
                  {items.map((item) => <EntryRow key={JSON.stringify([item.key,item.assignmentId,item.target])} item={item} entry={entries[item.key]} dayKey={dayKey} canLog={canLog} onSaved={(entry) => setEntries((previous) => ({ ...previous, [item.key]: entry }))} />)}
                </ul>
                {!kindFilter && <Link href={kind === "NUTRITION" ? "/coaching?section=nutrition" : "/coaching?section=habits"} className="mt-3 inline-block text-sm font-semibold text-[var(--c-accent)]">View weekly {kind === "NUTRITION" ? "nutrition" : "habits"} ›</Link>}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
