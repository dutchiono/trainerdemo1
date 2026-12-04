"use client";

import { useState } from "react";
import { feedback } from "@/lib/tactile";

const AREAS = [
  "Knee",
  "Hip",
  "Lower back",
  "Upper back",
  "Shoulder",
  "Elbow",
  "Wrist",
  "Neck",
  "Ankle",
  "Other",
];

type Kind = "INJURY_PAIN" | "CANNOT_PERFORM" | "FEEDBACK";

const KINDS: { id: Kind; label: string; hint: string }[] = [
  { id: "INJURY_PAIN", label: "Pain or injury", hint: "Something hurts" },
  { id: "CANNOT_PERFORM", label: "Can't do this", hint: "Unable to perform it" },
  { id: "FEEDBACK", label: "Note for coach", hint: "Anything else" },
];

export function FlagIssueSheet({
  open,
  movement,
  templateId,
  weekNumber,
  onClose,
  onSent,
}: {
  open: boolean;
  movement: string;
  templateId: string;
  weekNumber: number;
  onClose: () => void;
  onSent: () => void;
}) {
  const [kind, setKind] = useState<Kind>("INJURY_PAIN");
  const [area, setArea] = useState<string | null>(null);
  const [pain, setPain] = useState(4);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  async function send() {
    setSending(true);
    setError("");
    const res = await fetch("/api/alerts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: kind,
        workoutTemplateId: templateId,
        weekNumber,
        originalMovement: movement,
        bodyArea: kind === "INJURY_PAIN" ? area : null,
        painLevel: kind === "INJURY_PAIN" ? pain : null,
        details: details || null,
      }),
    });
    setSending(false);
    if (!res.ok) {
      setError("Could not send. Try again.");
      return;
    }
    feedback("done");
    setDetails("");
    setArea(null);
    onSent();
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report an issue"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="glass-pill max-h-[88vh] w-full max-w-md overflow-y-auto rounded-[28px] p-6 text-[var(--c-ink)]"
        style={{ background: "var(--c-bg)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--c-muted)]">
          Tell your coach
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">{movement}</h2>

        <div className="mt-5 grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => {
                feedback("select");
                setKind(k.id);
              }}
              className={`rounded-2xl px-2 py-3 text-center text-xs font-semibold ${
                kind === k.id
                  ? "bg-[var(--c-ink)] text-[var(--c-bg)]"
                  : "bg-[var(--c-surface-muted)] text-[var(--c-ink)]"
              }`}
            >
              {k.label}
              <span className="mt-0.5 block text-[10px] font-normal opacity-70">{k.hint}</span>
            </button>
          ))}
        </div>

        {kind === "INJURY_PAIN" && (
          <>
            <p className="mt-5 text-xs font-semibold text-[var(--c-muted)]">Where</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {AREAS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    feedback("select");
                    setArea(a);
                  }}
                  className={`rounded-full px-3.5 py-2 text-xs font-semibold ${
                    area === a
                      ? "bg-[var(--c-ink)] text-[var(--c-bg)]"
                      : "bg-[var(--c-surface-muted)] text-[var(--c-ink)]"
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>

            <div className="mt-5 flex items-baseline justify-between">
              <p className="text-xs font-semibold text-[var(--c-muted)]">How bad</p>
              <span className="num text-lg font-bold">{pain}/10</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={pain}
              onChange={(e) => setPain(Number(e.target.value))}
              className="mt-2 w-full accent-[var(--c-ink)]"
            />
          </>
        )}

        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={3}
          placeholder={
            kind === "CANNOT_PERFORM" ? "What stopped you?" : "What happened? What did it feel like?"
          }
          className="mt-5 w-full rounded-2xl bg-[var(--c-surface-muted)] px-4 py-3 text-sm text-[var(--c-ink)] placeholder:text-[var(--c-muted)]"
        />

        {error && <p className="mt-2 text-sm text-[var(--c-miss-ink)]">{error}</p>}

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[var(--c-surface-muted)] px-5 py-3.5 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={sending || (kind === "INJURY_PAIN" && !area)}
            onClick={() => void send()}
            className="flex-1 rounded-full bg-[var(--c-ink)] px-5 py-3.5 text-sm font-semibold text-[var(--c-bg)] disabled:opacity-40"
          >
            {sending ? "Sending…" : "Send to coach"}
          </button>
        </div>
      </div>
    </div>
  );
}
