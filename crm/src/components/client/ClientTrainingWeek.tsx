"use client";

import { useState } from "react";
import Link from "next/link";
import { WeekStrip } from "@/components/client/WeekStrip";
import type { WeekDaySlot } from "@/lib/client-experience";

type WeekBundle = {
  weekNumber: number;
  slots: WeekDaySlot[];
};

export function ClientTrainingWeek({
  programName,
  phaseName,
  phaseOverview,
  phaseGoal,
  initialWeek,
  weeks,
}: {
  programName: string;
  phaseName: string;
  phaseOverview: string | null;
  phaseGoal: string | null;
  initialWeek: number;
  weeks: WeekBundle[];
}) {
  const [weekNumber, setWeekNumber] = useState(initialWeek);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const currentBundle = weeks.find((w) => w.weekNumber === weekNumber) || weeks[0];
  const slots = currentBundle?.slots || [];

  function handleSelectDay(dayNumber: number) {
    setSelectedDay(dayNumber);
    const el = document.getElementById(`training-day-${dayNumber}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href="/coaching"
            aria-label="Back to Coaching"
            className="grid size-9 place-items-center rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] transition hover:border-[var(--c-accent)]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-[var(--c-ink)]">Training</h1>
            <p className="text-xs text-[var(--c-muted)]">{programName}</p>
          </div>
        </div>

        {/* Week Switcher */}
        <div className="flex items-center gap-1 rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] p-1 text-xs font-bold">
          <button
            type="button"
            disabled={weekNumber <= 1}
            onClick={() => {
              setWeekNumber((w) => Math.max(1, w - 1));
              setSelectedDay(null);
            }}
            aria-label="Previous week"
            className="grid size-7 place-items-center rounded-full text-[var(--c-ink)] transition hover:bg-[var(--c-surface-muted)] disabled:opacity-30"
          >
            ‹
          </button>
          <span className="px-2 text-[var(--c-ink)]">
            Wk {weekNumber}/{weeks.length}
          </span>
          <button
            type="button"
            disabled={weekNumber >= weeks.length}
            onClick={() => {
              setWeekNumber((w) => Math.min(weeks.length, w + 1));
              setSelectedDay(null);
            }}
            aria-label="Next week"
            className="grid size-7 place-items-center rounded-full text-[var(--c-ink)] transition hover:bg-[var(--c-surface-muted)] disabled:opacity-30"
          >
            ›
          </button>
        </div>
      </header>

      {/* Week Strip Card */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
        <WeekStrip slots={slots} selectedDay={selectedDay} onSelectDay={handleSelectDay} />
      </section>

      {/* Day-by-Day Schedule List (Image 3) */}
      <section className="divide-y divide-[var(--c-border)]">
        {slots.map((slot) => {
          const isHighlighted = selectedDay === slot.dayNumber;
          const completedExercises = slot.session?.results.filter((r) => r.completed).length || 0;
          const totalExercises = slot.template?.exercises.length || 0;

          return (
            <div
              key={slot.dateKey}
              id={`training-day-${slot.dayNumber}`}
              className={`grid grid-cols-[52px_1fr] items-center gap-3 py-4 transition ${
                isHighlighted ? "rounded-2xl bg-[var(--c-accent-soft)]/50 px-2" : ""
              }`}
            >
              {/* Left Date Column */}
              <div className="text-left">
                <span
                  className={`block text-[11px] font-extrabold uppercase tracking-wide ${
                    slot.isToday ? "text-[var(--c-accent)]" : "text-[var(--c-muted)]"
                  }`}
                >
                  {slot.threeLetterDay}
                </span>
                <span
                  className={`text-lg font-black ${
                    slot.isToday ? "text-[var(--c-accent)]" : "text-[var(--c-ink)]"
                  }`}
                >
                  {slot.dayOfMonth}
                </span>
              </div>

              {/* Right Workout Card or Rest Day */}
              {slot.template ? (
                <Link
                  href={`/workouts/${slot.template.id}?week=${weekNumber}`}
                  className={`group flex items-center justify-between gap-3 rounded-2xl p-4 transition ${
                    slot.status === "COMPLETED"
                      ? "bg-[var(--c-accent)] text-[var(--c-accent-on)] shadow-sm"
                      : slot.status === "IN_PROGRESS"
                        ? "border-2 border-[var(--c-accent)] bg-[var(--c-surface)] text-[var(--c-ink)] shadow-[var(--c-shadow)]"
                        : "border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] shadow-[var(--c-shadow)] hover:border-[var(--c-accent)]"
                  }`}
                >
                  <div className="min-w-0">
                    <strong className="block truncate text-base font-black">
                      {slot.template.name}
                    </strong>
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold ${
                        slot.status === "COMPLETED" ? "opacity-90" : "text-[var(--c-muted)]"
                      }`}
                    >
                      {slot.status === "COMPLETED" && (
                        <span>
                          Completed · {completedExercises || totalExercises}/{totalExercises} exercises
                        </span>
                      )}
                      {slot.status === "IN_PROGRESS" && (
                        <span className="text-[var(--c-accent)]">
                          In progress · {completedExercises}/{totalExercises} exercises
                        </span>
                      )}
                      {slot.status === "SKIPPED" && <span>Skipped · {totalExercises} exercises</span>}
                      {slot.status === "MISSED" && (
                        <>
                          <span className="text-[var(--c-miss-ink)]">Missed</span>
                          <span>· {totalExercises} exercises</span>
                        </>
                      )}
                      {slot.status === "TODAY" && (
                        <>
                          <span className="text-[var(--c-accent)]">Today</span>
                          <span>· {totalExercises} exercises</span>
                        </>
                      )}
                      {slot.status === "UPCOMING" && (
                        <span>
                          {slot.template.sessionFocus} · {totalExercises} exercises
                        </span>
                      )}
                    </div>
                  </div>

                  {slot.status === "COMPLETED" ? (
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                  ) : (
                    <span className="shrink-0 text-[var(--c-muted)] transition group-hover:translate-x-0.5 group-hover:text-[var(--c-accent)]">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </span>
                  )}
                </Link>
              ) : (
                <div className="rounded-2xl border border-dashed border-[var(--c-border)] px-4 py-3 text-xs font-semibold text-[var(--c-muted)]">
                  Rest &amp; recovery
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Collapsible Phase Overview & Goal */}
      {(phaseOverview || phaseGoal) && (
        <details className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-black text-[var(--c-ink)]">
            <span>Phase guide · {phaseName}</span>
            <span className="text-xs font-bold text-[var(--c-accent)]">Details</span>
          </summary>
          <div className="mt-3 space-y-3 border-t border-[var(--c-border)] pt-3 text-sm">
            {phaseOverview && (
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
                  Phase overview
                </p>
                <p className="mt-1 text-[var(--c-muted)]">{phaseOverview}</p>
              </div>
            )}
            {phaseGoal && (
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
                  Phase goal
                </p>
                <p className="mt-1 text-[var(--c-muted)]">{phaseGoal}</p>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
