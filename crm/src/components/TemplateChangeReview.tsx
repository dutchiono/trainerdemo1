"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

type Change = { type: "add" | "edit" | "remove"; label: string };
type Inspection = { changes: Change[]; linkedPlanCount: number; earliestDate: string; baselineToken: string; saveUnavailableReason?: string };
type Preview = {
  previewToken: string;
  fromDate: string;
  linkedPlanCount: number;
  affectedPlanCount: number;
  changes: Array<Change & { count: number; dates?: string[] }>;
  skips: Array<{ reason: string; count: number }>;
};
type Mutation = { kind: "WORKOUT" | "HABIT" | "NUTRITION"; programId: string; mutation: object };
type Saved = { saved: boolean; applied: number; revisionId?: string };
type Pending = { trigger: HTMLElement | null; request: Mutation; inspection: Inspection; preview?: Preview; onSaved: (result: Saved) => void; onDiscard: () => void };

const primary = "rounded-lg bg-field-forest px-4 py-2 text-sm font-black text-white disabled:opacity-50";
const secondary = "rounded-lg border border-field-stone bg-white px-4 py-2 text-sm font-bold disabled:opacity-50";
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
  // Keep all three editors inert until the saved server props are refreshed.
  // A new edit must not race a pending RSC refresh and lose the typed value.
  const [refreshing,startRefresh] = useTransition();
  const lock = useRef(false);

  async function review(request: Mutation, onSaved: (result: Saved) => void, onDiscard: () => void) {
    if (lock.current || pending || refreshing) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lock.current = true;
    setChecking(true);
    setMessage("");
    try {
      const inspection = await requestReview<Inspection>({ ...request, action: "inspect" });
      if (inspection.saveUnavailableReason) {
        setPending({ trigger, request, inspection, onSaved, onDiscard });
        return;
      }
      if (!inspection.changes.length) { setMessage("No changes to save."); return; }
      if (inspection.linkedPlanCount > 0) {
        const preview = await requestReview<Preview>({ ...request, action: "preview", baselineToken: inspection.baselineToken });
        setPending({ trigger, request, inspection, preview, onSaved, onDiscard });
        return;
      }
      const result = await requestReview<Saved>({ ...request, action: "commit", baselineToken: inspection.baselineToken });
      if (!result.saved) throw new Error("The template was not saved.");
      startRefresh(()=>{ onSaved(result); setMessage("Saved."); });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not review the template.");
    } finally {
      setChecking(false);
      lock.current = false;
    }
  }

  return {
    review,
    busy: checking || refreshing || Boolean(pending),
    dialog: pending ? <TemplateChangeReview pending={pending} onClose={() => setPending(null)} onSaved={(result) => {
      setPending(null);
      startRefresh(()=>{
        pending.onSaved(result);
        const applied = result.applied;
        const floor = pending.preview?.fromDate;
        setMessage(applied === 0 ? "Template saved. No existing plans changed." :
          `Template saved. Changes scheduled for ${applied} ${applied === 1 ? "plan" : "plans"}${floor ? ` on or after ${floor}` : ""}. Today stays unchanged.`);
      });
    }} /> : null,
  };
}

function TemplateChangeReview({ pending, onClose, onSaved }: { pending: Pending; onClose: () => void; onSaved: (result: Saved) => void }) {
  const { inspection, request, trigger, preview } = pending;
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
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

  async function save() {
    if (lock.current || inspection.saveUnavailableReason || !preview) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await requestReview<Saved>({
        ...request, action: "commit", baselineToken: inspection.baselineToken, previewToken: preview.previewToken,
      });
      if (!result.saved) throw new Error("The template was not saved.");
      onSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the template.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const linked = preview?.linkedPlanCount ?? inspection.linkedPlanCount;
  const affected = preview?.affectedPlanCount ?? 0;
  return (
    <dialog ref={dialog} aria-labelledby={title} data-testid="template-change-review" aria-busy={busy}
      onCancel={(event) => { event.preventDefault(); if (!lock.current) onClose(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-field-stone bg-field-mist p-0 text-field-forest shadow-2xl backdrop:bg-black/50">
      <div className="space-y-4 p-4 sm:p-6">
        <header>
          <h2 id={title} className="text-xl font-black">Review template changes</h2>
          <p className="mt-1 text-sm text-field-muted">{linked} active {linked === 1 ? "plan uses" : "plans use"} this template. Nothing has been saved yet.</p>
        </header>
        {Boolean(inspection.changes.length) && <ul className="divide-y divide-[#D9D5CC] rounded-xl border border-field-line bg-white px-3 text-sm">
          {inspection.changes.map((change, index) => <li key={index} className="break-words py-2"><strong>{verb[change.type]}:</strong> {change.label}</li>)}
        </ul>}
        {inspection.saveUnavailableReason && <p role="note" className="rounded-lg border border-field-line bg-field-surface-muted p-3 text-sm">{inspection.saveUnavailableReason}</p>}
        {preview && <section aria-label="Change preview" className="space-y-2">
          <h3 className="font-black">Effect on existing plans</h3>
          <p className="text-sm">{affected > 0
            ? `Saving will update ${affected} of ${linked} active ${linked === 1 ? "plan" : "plans"} on or after ${preview.fromDate}.`
            : "Saving this change won’t update any existing plans."}</p>
          <p className="text-sm text-field-muted">Today is unchanged. Past logs and client-specific edits stay intact.</p>
          {(preview.changes.length > 0 || preview.skips.length > 0) && <ul className="rounded-lg border border-field-line bg-white p-3 text-sm">
            {preview.changes.map((change, index) => <li key={index} className="mt-1 break-words">
              {verb[change.type]}: {change.label} · {change.count} {change.count === 1 ? "entry" : "entries"}
              {Boolean(change.dates?.length) && <details><summary className="cursor-pointer text-field-muted">Show dates</summary><p>{change.dates?.join(", ")}</p></details>}
            </li>)}
            {preview.skips.map((skip, index) => <li key={`skip-${index}`} className="mt-1 text-field-muted">Skipped: {skip.reason} ({skip.count})</li>)}
          </ul>}
        </section>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-bold text-red-800">{error}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-field-line pt-4">
          <button type="button" className={secondary} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => { onClose(); pending.onDiscard(); }}>Discard edits</button>
          <button type="button" className={primary} disabled={busy || Boolean(inspection.saveUnavailableReason) || !preview} onClick={() => void save()}>Save changes</button>
        </footer>
      </div>
    </dialog>
  );
}
