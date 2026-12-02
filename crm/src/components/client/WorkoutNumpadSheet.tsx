"use client";

import { useEffect } from "react";

export function WorkoutNumpadSheet({
  open,
  field,
  label,
  value,
  unit,
  onChangeValue,
  onToggleUnit,
  onDone,
}: {
  open: boolean;
  field: "load" | "reps";
  label: string;
  value: string;
  unit: "lb" | "kg";
  onChangeValue: (next: string) => void;
  onToggleUnit: () => void;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        onDone();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        onChangeValue(value.slice(0, -1));
      } else if (/^[0-9.]$/.test(event.key)) {
        if (event.key === "." && value.includes(".")) return;
        event.preventDefault();
        onChangeValue(`${value}${event.key}`);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, value, onChangeValue, onDone]);

  if (!open) return null;

  function appendDigit(char: string) {
    if (char === "." && value.includes(".")) return;
    if (value.length >= 8) return;
    onChangeValue(`${value}${char}`);
  }

  function stepNumber(direction: 1 | -1) {
    const parsed = parseFloat(value);
    const base = Number.isFinite(parsed) ? parsed : 0;
    const step = field === "reps" ? 1 : unit === "kg" ? 2.5 : 5;
    const next = Math.max(0, Math.round((base + direction * step) * 10) / 10);
    onChangeValue(String(next));
  }

  const keyBtn =
    "grid h-13 place-items-center rounded-xl bg-[var(--c-surface)] text-xl font-bold text-[var(--c-ink)] shadow-xs transition active:scale-95 hover:opacity-90";
  const sideBtn =
    "grid h-13 place-items-center rounded-xl bg-[var(--c-surface-muted)] text-lg font-black text-[var(--c-ink)] transition active:scale-95 hover:opacity-90";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Enter ${label}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px]"
      onClick={onDone}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl border-t border-[var(--c-border)] bg-[var(--c-bg)] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between rounded-t-3xl border-b border-[var(--c-border)] bg-[var(--c-surface)] px-5 py-4">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--c-muted)]">
            {label}
          </span>
          <div className="flex items-center gap-1">
            <span className="text-2xl font-black tabular-nums text-[var(--c-ink)]">
              {value || "0"}
            </span>
            <span className="inline-block h-6 w-0.5 animate-pulse bg-[var(--c-accent)]" />
          </div>
          <span className="text-sm font-bold text-[var(--c-muted)]">
            {field === "load" ? unit : "reps"}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2.5 p-3.5">
          <button type="button" onClick={() => appendDigit("1")} className={keyBtn}>1</button>
          <button type="button" onClick={() => appendDigit("2")} className={keyBtn}>2</button>
          <button type="button" onClick={() => appendDigit("3")} className={keyBtn}>3</button>
          {field === "load" ? (
            <button type="button" onClick={onToggleUnit} className={sideBtn}>
              {unit === "lb" ? "kg" : "lb"}
            </button>
          ) : (
            <button type="button" onClick={() => onChangeValue("")} className={`${sideBtn} text-xs uppercase`}>
              Clear
            </button>
          )}

          <button type="button" onClick={() => appendDigit("4")} className={keyBtn}>4</button>
          <button type="button" onClick={() => appendDigit("5")} className={keyBtn}>5</button>
          <button type="button" onClick={() => appendDigit("6")} className={keyBtn}>6</button>
          <button type="button" onClick={() => stepNumber(1)} aria-label="Increase" className={sideBtn}>+</button>

          <button type="button" onClick={() => appendDigit("7")} className={keyBtn}>7</button>
          <button type="button" onClick={() => appendDigit("8")} className={keyBtn}>8</button>
          <button type="button" onClick={() => appendDigit("9")} className={keyBtn}>9</button>
          <button type="button" onClick={() => stepNumber(-1)} aria-label="Decrease" className={sideBtn}>−</button>

          <button type="button" onClick={() => appendDigit(".")} className={keyBtn}>.</button>
          <button type="button" onClick={() => appendDigit("0")} className={keyBtn}>0</button>
          <button
            type="button"
            onClick={() => onChangeValue(value.slice(0, -1))}
            aria-label="Backspace"
            className={keyBtn}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="size-5">
              <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
              <path d="m18 9-6 6" />
              <path d="m12 9 6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onDone}
            className="grid h-13 place-items-center rounded-xl bg-[var(--c-accent)] text-base font-black text-[var(--c-accent-on)] shadow-sm transition active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
