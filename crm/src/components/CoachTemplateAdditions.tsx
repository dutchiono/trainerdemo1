"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const kindLabels = { HABIT: "Habits", NUTRITION: "Scheduled nutrition" } as const;
export type TemplateAdditionKind = keyof typeof kindLabels;

type Addition = { title: string; target: string | null; type: TemplateAdditionKind; dates: string[] };
type Skip = { reason: string; count: number };
type Preview = { previewToken: string; fromDate: string; earliestDate: string; additions: Addition[]; skips: Skip[] };
type Applied = { applied: number; fromDate: string };

const skipLabels: Record<string, string> = {
  alreadyAssigned: "Already assigned or individually edited",
  existingTarget: "An item with that name is already planned on the date",
  protectedDate: "Date has existing activity or an individual removal",
  outsideProgram: "Outside the active program dates",
  legacyAssignment: "Assignment has no compatible template snapshot",
  changedSchedule: "An assigned day from the template was moved or removed",
};

const dateKey = /^\d{4}-\d{2}-\d{2}$/;
const outlined = "min-h-11 rounded-lg border border-field-forest px-4 py-2 font-bold text-field-forest disabled:opacity-50";
const filled = "min-h-11 rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-50";

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .format(new Date(value + "T12:00:00Z"));
}

function itemCount(count: number) {
  return count + (count === 1 ? " scheduled item" : " scheduled items");
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !dateKey.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function CoachTemplateAdditions({ assignmentId, athleteName, kinds }: {
  assignmentId: string;
  athleteName: string;
  kinds: readonly TemplateAdditionKind[];
}) {
  const router = useRouter();
  const [fromDate, setFromDate] = useState("");
  const [earliestDate, setEarliestDate] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState<"preview" | "apply" | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Applied | null>(null);
  const inFlight = useRef(false);
  const scope = kinds.map((kind) => kindLabels[kind]).join(" and ").toLowerCase();
  const count = preview?.additions.reduce((sum, row) => sum + row.dates.length, 0) ?? 0;

  async function request(body: { action: "preview" | "apply"; fromDate?: string; previewToken?: string }) {
    const response = await fetch(`/api/program-assignments/${encodeURIComponent(assignmentId)}/template-additions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(typeof data?.error === "string" ? data.error : "Could not prepare template additions. Try again.");
    }
    return data;
  }

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setPending("preview");
    setError("");
    setReceipt(null);
    setPreview(null);
    try {
      const data: Preview = await request({ action: "preview", ...(fromDate ? { fromDate } : {}) });
      if (!data || !validDate(data.fromDate) || !validDate(data.earliestDate) || data.fromDate < data.earliestDate ||
        (fromDate && data.fromDate !== fromDate) || typeof data.previewToken !== "string" ||
        !Array.isArray(data.additions) || (data.additions.length > 0 && !data.previewToken) || !data.additions.every((row) =>
          row && typeof row.title === "string" && (row.target === null || typeof row.target === "string") &&
          kinds.includes(row.type) && Array.isArray(row.dates) && row.dates.length > 0 &&
          row.dates.every((date) => validDate(date) && date >= data.fromDate)) ||
        !Array.isArray(data.skips) || !data.skips.every((row) =>
          row && typeof row.reason === "string" && Number.isSafeInteger(row.count) && row.count >= 0)) {
        throw new Error("The preview could not be verified. No changes were applied.");
      }
      setFromDate(data.fromDate);
      setEarliestDate(data.earliestDate);
      setPreview(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not preview additions. No changes were applied.");
    } finally {
      setPending(null);
      inFlight.current = false;
    }
  }

  async function apply() {
    if (inFlight.current || !preview || preview.fromDate !== fromDate || count === 0) return;
    inFlight.current = true;
    setPending("apply");
    setError("");
    try {
      const data: Applied = await request({ action: "apply", fromDate: preview.fromDate, previewToken: preview.previewToken });
      if (!data || !Number.isSafeInteger(data.applied) || data.applied !== count || data.fromDate !== preview.fromDate) {
        throw new Error("Could not verify the result. Review a fresh preview before applying again.");
      }
      setReceipt(data);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm the result. Review a fresh preview before trying again.");
    } finally {
      setPreview(null);
      setPending(null);
      inFlight.current = false;
    }
  }

  return (
    <details className="mt-5 rounded-xl border border-field-line bg-white px-4">
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-field-forest">Apply template additions</summary>
      <div className="space-y-3 pb-4">
        <p className="text-sm">Bring new {scope} into <strong>{athleteName}&apos;s assignment only</strong>.</p>
        <p className="text-sm text-field-muted">This adds new scheduled items only. It does not replace manual edits, restore removed items, or change existing history, workouts, or daily macro targets.</p>
        <form onSubmit={prepare} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">
            Start date
            <input
              type="date"
              value={fromDate}
              {...(earliestDate ? { min: earliestDate } : {})}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPreview(null);
                setReceipt(null);
                setError("");
              }}
              disabled={pending !== null}
              className="min-h-11 rounded-lg border border-field-stone bg-white px-3 py-2 text-sm"
            />
          </label>
          <button type="submit" className={outlined} disabled={pending !== null}>
            {pending === "preview" ? "Preparing preview…" : "Preview additions"}
          </button>
        </form>
        <p className="text-xs text-field-muted">
          {earliestDate ? `Earliest start: ${dateLabel(earliestDate)} (program calendar).` : "Leave blank to start tomorrow or when this program starts, whichever is later."}
          {" "}Previewing does not change this assignment.
        </p>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {receipt && <p role="status" className="text-sm font-semibold text-field-forest">Added {itemCount(receipt.applied)} to this assignment from {dateLabel(receipt.fromDate)}.</p>}
        {preview && (
          <section aria-label="Template additions preview" className="rounded-xl border border-field-line p-3">
            <h3 className="font-bold">{count > 0 ? itemCount(count) + " to add" : "No new items to add"}</h3>
            <p className="mt-1 text-sm text-field-muted">From {dateLabel(preview.fromDate)} · {athleteName}&apos;s assignment</p>
            {preview.additions.length > 0 && (
              <ul className="mt-2 divide-y divide-[#E7E4DC]">
                {preview.additions.map((row, index) => {
                  const dates = [...row.dates].sort();
                  return (
                    <li key={index} className="py-2 text-sm">
                      <strong>{row.title}</strong>{row.target ? ` · ${row.target}` : ""}
                      <p className="text-field-muted">{kindLabels[row.type]} · {dates.length} {dates.length === 1 ? "date" : "dates"} · {dateLabel(dates[0])}{dates.length > 1 ? ` to ${dateLabel(dates[dates.length - 1])}` : ""}</p>
                      {dates.length > 1 && <details className="mt-1"><summary className="cursor-pointer font-semibold text-field-forest">Show dates for {row.title}</summary><ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-field-muted">{dates.map((date) => <li key={date}>{dateLabel(date)}</li>)}</ul></details>}
                    </li>
                  );
                })}
              </ul>
            )}
            {preview.skips.some((row) => row.count > 0) && (
              <details className="mt-2 text-sm text-field-muted">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">Skipped items</summary>
                <ul className="space-y-1">
                  {preview.skips.filter((row) => row.count > 0).map((row) => <li key={row.reason}>{skipLabels[row.reason] ?? "Not eligible for automatic addition"}: {row.count}</li>)}
                </ul>
              </details>
            )}
            {count > 0 && (
              <button type="button" className={filled + " mt-3"} onClick={() => void apply()} disabled={pending !== null}>
                {pending === "apply" ? "Applying…" : "Apply to this assignment"}
              </button>
            )}
          </section>
        )}
      </div>
    </details>
  );
}
