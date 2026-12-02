"use client";

import { ExerciseVideoThumb } from "@/components/client/ExerciseVideoModal";
import type { ClientExercise } from "@/lib/client-experience";

function formatClock(totalSeconds: number) {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RestTimerSheet({
  open,
  secondsLeft,
  totalSeconds,
  nextUp,
  onAdjust,
  onMinimize,
  onSkip,
  onOpenVideo,
}: {
  open: boolean;
  secondsLeft: number;
  totalSeconds: number;
  nextUp: { exercise: ClientExercise; label: string } | null;
  onAdjust: (delta: number) => void;
  onMinimize: () => void;
  onSkip: () => void;
  onOpenVideo: (exercise: ClientExercise) => void;
}) {
  if (!open) return null;

  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const progress = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const dashOffset = circumference * (1 - progress);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rest timer"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-3 backdrop-blur-xs sm:items-center"
      onClick={onMinimize}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] px-6 pb-7 pt-5 text-[var(--c-ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize rest timer"
            className="grid size-9 place-items-center rounded-full text-[var(--c-ink)] transition hover:bg-[var(--c-surface-muted)]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="size-5">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <h2 className="text-base font-black text-[var(--c-ink)]">Rest timer</h2>
          <span className="size-9" aria-hidden="true" />
        </div>

        <div className="mt-5 flex justify-center">
          <div className="relative grid size-56 place-items-center">
            <svg viewBox="0 0 212 212" className="size-full -rotate-90">
              <circle
                cx="106"
                cy="106"
                r={radius}
                fill="none"
                stroke="var(--c-surface-muted)"
                strokeWidth="6"
              />
              <circle
                cx="106"
                cy="106"
                r={radius}
                fill="none"
                stroke="var(--c-accent)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center">
              <span className="text-5xl font-black tracking-tight tabular-nums text-[var(--c-accent)]">
                {formatClock(secondsLeft)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between px-4">
          <button
            type="button"
            onClick={() => onAdjust(-30)}
            className="grid size-16 place-items-center rounded-full bg-[var(--c-accent)] text-sm font-black text-[var(--c-accent-on)] shadow-md transition hover:opacity-90 active:scale-95"
          >
            -30s
          </button>
          <button
            type="button"
            onClick={() => onAdjust(30)}
            className="grid size-16 place-items-center rounded-full bg-[var(--c-accent)] text-sm font-black text-[var(--c-accent-on)] shadow-md transition hover:opacity-90 active:scale-95"
          >
            +30s
          </button>
        </div>

        {nextUp && (
          <div className="mt-7">
            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-muted)]">
              Next up
            </p>
            <div className="flex items-center gap-3.5 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface-muted)]/60 p-3">
              <ExerciseVideoThumb
                exercise={nextUp.exercise}
                size="sm"
                onOpen={() => onOpenVideo(nextUp.exercise)}
              />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-sm font-black text-[var(--c-ink)]">
                  {nextUp.exercise.movement}
                </strong>
                <span className="mt-0.5 block text-xs text-[var(--c-muted)]">{nextUp.label}</span>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-full px-5 py-2 text-sm font-bold text-[var(--c-muted)] transition hover:bg-[var(--c-surface-muted)] hover:text-[var(--c-ink)]"
          >
            Skip timer
          </button>
        </div>
      </div>
    </div>
  );
}
