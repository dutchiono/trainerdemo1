"use client";

import { useEffect, useId, useRef, useState } from "react";

type Change = { type: "add" | "edit" | "remove"; label: string };
type Assignment = { id: string; label: string };
type Plan = Assignment & {
  changes: Array<Change & { count: number; dates?: string[] }>;
  skips: Array<{ reason: string; count: number }>;
};
type Inspection = { changes: Change[]; assignments: Assignment[]; earliestDate: string; baselineToken: string; applyUnavailableReason?: string; saveUnavailableReason?: string };
type Preview = { previewToken: string; assignments: Plan[] };
type Mutation = { kind: "WORKOUT" | "HABIT" | "NUTRITION"; programId: string; mutation: object };
type Saved = { saved: boolean; applied: number; revisionId?: string };
type Pending = { trigger: HTMLElement | null; request: Mutation; inspection: Inspection; onSaved: (result: Saved) => void; onDiscard: () => void };

const primary = "rounded-lg bg-[#2A2926] px-4 py-2 text-sm font-black text-white disabled:opacity-50";
const secondary = "rounded-lg border border-[#BDB2A1] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50";
const maxPlans = 20;
const verb = { add: "Add", edit: "Change", remove: "Remove" };

async function requestReview<T>(body: object): Promise<T> {
  const response = await fetch("/api/template-change-review", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "Could not save the template.");
  return result as T;
}

export function useTemplateChangeReview(setMessage: (message: string) => void) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [checking, setChecking] = useState(false);
  const lock = useRef(false);

  async function review(request: Mutation, onSaved: (result: Saved) => void, onDiscard: () => void) {
    if (lock.current || pending) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lock.current = true;
    setChecking(true);
    setMessage("");
    try {
      const inspection = await requestReview<Inspection>({ ...request, action: "inspect" });
      if (inspection.saveUnavailableReason || (inspection.changes.length && inspection.assignments.length)) { setPending({ trigger, request, inspection, onSaved, onDiscard }); return; }
      if (!inspection.changes.length) { setMessage("No changes to save."); return; }
      const result = await requestReview<Saved>({ ...request, action: "commit", baselineToken: inspection.baselineToken });
      if (!result.saved) throw new Error("The template was not saved.");
      onSaved(result);
      setMessage("Saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not review the template.");
    } finally {
      setChecking(false);
      lock.current = false;
    }
  }

  return {
    review,
    busy: checking || Boolean(pending),
    dialog: pending ? <TemplateChangeReview pending={pending} onClose={() => setPending(null)} onSaved={(result, saveOnly) => {
      setPending(null);
      pending.onSaved(result);
      const applied = result.applied;
      setMessage(saveOnly ? "Template saved. Existing plans unchanged." : applied === 1 ? "Template saved and 1 plan updated." : `Template saved and ${applied} plans updated.`);
    }} /> : null,
  };
}

function TemplateChangeReview({ pending, onClose, onSaved }: { pending: Pending; onClose: () => void; onSaved: (result: Saved, saveOnly: boolean) => void }) {
  const { inspection, request, trigger } = pending;
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [scope, setScope] = useState<"new" | "existing">("new");
  const [selected, setSelected] = useState<string[]>([]);
  const [fromDate, setFromDate] = useState(inspection.earliestDate);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
      requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus(); });
    };
  }, [trigger]);

  async function run(operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await operation(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not complete the request."); }
    finally { lock.current = false; setBusy(false); }
  }

  function loadPreview() {
    setPreview(null);
    void run(async () => setPreview(await requestReview<Preview>({
      ...request, action: "preview", baselineToken: inspection.baselineToken, assignmentIds: selected, fromDate,
    })));
  }

  const canApply = !inspection.saveUnavailableReason && !inspection.applyUnavailableReason;
  const includeExisting = canApply && scope === "existing";
  const applicable = preview?.assignments.some((plan) => plan.changes.some((change) => change.count > 0));

  function selectScope(next: "new" | "existing") {
    setScope(next);
    setPreview(null);
    setError("");
  }

  function save() {
    if (inspection.saveUnavailableReason || (includeExisting && !applicable)) return;
    void run(async () => {
      const result = await requestReview<Saved>({
        ...request, action: "commit", baselineToken: inspection.baselineToken,
        ...(includeExisting ? { assignmentIds: selected, fromDate, previewToken: preview?.previewToken } : {}),
      });
      if (!result.saved) throw new Error("The template was not saved.");
      onSaved(result, !includeExisting);
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby={title} data-testid="template-change-review" aria-busy={busy}
      onCancel={(event) => { event.preventDefault(); if (!lock.current) onClose(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-[#BDB2A1] bg-[#F9F7F1] p-0 text-[#2A2926] shadow-2xl backdrop:bg-black/50">
      <div className="space-y-4 p-4 sm:p-6">
        <header>
          <h2 id={title} className="text-xl font-black">Review template changes</h2>
          <p className="mt-1 text-sm text-[#6B665E]">{inspection.assignments.length} active {inspection.assignments.length === 1 ? "plan uses" : "plans use"} this template. Nothing has been saved yet.</p>
        </header>
        <ul className="divide-y divide-[#D9D5CC] rounded-xl border border-[#D9D5CC] bg-white px-3 text-sm">
          {inspection.changes.map((change, index) => <li key={index} className="break-words py-2"><strong>{verb[change.type]}:</strong> {change.label}</li>)}
        </ul>
        {(inspection.saveUnavailableReason || inspection.applyUnavailableReason) && <p role="note" className="rounded-lg border border-[#D9D5CC] bg-[#F1EEE7] p-3 text-sm">{inspection.saveUnavailableReason || inspection.applyUnavailableReason}</p>}
        {!inspection.saveUnavailableReason && <fieldset disabled={busy} className="grid gap-2">
          <legend className="mb-2 font-black">Who should get these changes?</legend>
          <label className="flex items-center gap-2 rounded-lg border border-[#D9D5CC] bg-white p-3 text-sm">
            <input type="radio" name={title + "-scope"} checked={scope === "new"} onChange={() => selectScope("new")} />
            New assignments only
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[#D9D5CC] bg-white p-3 text-sm has-[:disabled]:opacity-60">
            <input type="radio" name={title + "-scope"} checked={includeExisting} disabled={!canApply} onChange={() => selectScope("existing")} />
            New assignments and selected existing plans
          </label>
        </fieldset>}
        {includeExisting && <section aria-label="Apply to existing plans" className="space-y-3">
          <fieldset disabled={busy} className="grid gap-3">
            <legend className="mb-2 font-black">Choose client plans</legend>
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-lg border border-[#D9D5CC] bg-white p-3">
              {inspection.assignments.map((assignment) => (
                <label key={assignment.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selected.includes(assignment.id)} disabled={selected.length >= maxPlans && !selected.includes(assignment.id)} onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((items) => checked ? (items.length < maxPlans ? [...items, assignment.id] : items) : items.filter((item) => item !== assignment.id));
                    setPreview(null); setError("");
                  }} />{assignment.label}
                </label>
              ))}
            </div>
            {inspection.assignments.length > maxPlans && <p className="text-sm text-[#6B665E]">{selected.length >= maxPlans ? "20 plans selected. Uncheck a plan to choose another." : "Choose up to 20 plans at a time."}</p>}
            <label className="grid max-w-xs gap-1 text-sm font-bold">Start date
              <input type="date" required min={inspection.earliestDate} value={fromDate} onChange={(event) => {
                setFromDate(event.target.value); setPreview(null); setError("");
              }} className="rounded-lg border border-[#BDB2A1] bg-white px-3 py-2" />
            </label>
          </fieldset>
          <p className="text-sm text-[#6B665E]">Only eligible changes on or after this date will be applied. Past logs and client-specific edits stay intact.</p>
          <button type="button" className={secondary} disabled={busy || !selected.length || !fromDate || fromDate < inspection.earliestDate} onClick={loadPreview}>Preview changes</button>
        </section>}
        {includeExisting && preview && <section aria-label="Change preview" aria-live="polite" className="space-y-2">
          <h3 className="font-black">Change preview</h3>
          {preview.assignments.map((plan) => <div key={plan.id} className="rounded-lg border border-[#D9D5CC] bg-white p-3 text-sm">
            <strong>{plan.label}</strong>
            {plan.changes.length === 0 && <p>No applicable changes.</p>}
            <ul>
              {plan.changes.map((change, index) => <li key={index} className="mt-1 break-words">
                {verb[change.type]}: {change.label} · {change.count} {change.count === 1 ? "entry" : "entries"}
                {Boolean(change.dates?.length) && <details><summary className="cursor-pointer text-[#6B665E]">Show dates</summary><p>{change.dates?.join(", ")}</p></details>}
              </li>)}
              {plan.skips.map((skip, index) => <li key={`skip-${index}`} className="mt-1 text-[#6B665E]">Skipped: {skip.reason} ({skip.count})</li>)}
            </ul>
          </div>)}
          {!applicable && <p className="text-sm">Choose New assignments only to save without changing existing plans.</p>}
        </section>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-bold text-red-800">{error}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-[#D9D5CC] pt-4">
          <button type="button" className={secondary} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => { onClose(); pending.onDiscard(); }}>Discard edits</button>
          <button type="button" className={primary} disabled={busy || Boolean(inspection.saveUnavailableReason) || (includeExisting && !applicable)} onClick={save}>Save changes</button>
        </footer>
      </div>
    </dialog>
  );
}
