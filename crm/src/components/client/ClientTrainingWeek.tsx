"use client";

import { useState } from "react";
import Link from "next/link";
import { WeekStrip } from "@/components/client/WeekStrip";
import type { WeekDaySlot } from "@/lib/client-experience";

export function ClientTrainingWeek({
  programName,
  phaseName,
  phaseOverview,
  phaseGoal,
  weekNumber,
  currentWorkoutAssignmentId,
  totalWeeks,
  slots,
}: {
  programName: string;
  phaseName: string;
  phaseOverview: string | null;
  phaseGoal: string | null;
  weekNumber: number;
  currentWorkoutAssignmentId: string | null;
  totalWeeks: number;
  slots: WeekDaySlot[];
}) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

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
          <Link
            href={weekNumber > 1 ? `/workouts?week=${weekNumber - 1}` : "/workouts?week=1"}
            aria-disabled={weekNumber <= 1}
            aria-label="Previous week"
            className={`grid size-7 place-items-center rounded-full text-[var(--c-ink)] transition hover:bg-[var(--c-surface-muted)] ${weekNumber <= 1 ? "pointer-events-none opacity-30" : ""}`}
          >
            ‹
          </Link>
          <span className="px-2 text-[var(--c-ink)]">
            Wk {weekNumber}/{totalWeeks}
          </span>
          <Link
            href={weekNumber < totalWeeks ? `/workouts?week=${weekNumber + 1}` : `/workouts?week=${totalWeeks}`}
            aria-disabled={weekNumber >= totalWeeks}
            aria-label="Next week"
            className={`grid size-7 place-items-center rounded-full text-[var(--c-ink)] transition hover:bg-[var(--c-surface-muted)] ${weekNumber >= totalWeeks ? "pointer-events-none opacity-30" : ""}`}
          >
            ›
          </Link>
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
              {slot.workouts.length ? (
                <div className="min-w-0 space-y-2">
                {slot.workouts.map((workout) => {
                  const completedExercises = workout.session?.results.filter((r) => r.completed).length || 0;
                  const totalExercises = workout.template.exercises.length;
                  const directAction = totalExercises > 0 && workout.status === "IN_PROGRESS" ? "Resume workout"
                    : totalExercises > 0 && workout.status === "TODAY" ? "Start workout" : null;
                  return (
                <Link key={`${workout.template.id}:${workout.sourceDayNumber}`}
                  href={`/workouts/${workout.template.id}?week=${workout.weekNumber}&day=${workout.sourceDayNumber}${workout.assignmentId !== currentWorkoutAssignmentId ? `&date=${slot.dateKey}` : directAction ? "&mode=log" : ""}`}
                  className={`group flex items-center justify-between gap-3 rounded-2xl p-4 transition ${
                    workout.status === "COMPLETED"
                      ? "bg-[var(--c-accent)] text-[var(--c-accent-on)] shadow-sm"
                      : workout.status === "IN_PROGRESS"
                        ? "border-2 border-[var(--c-accent)] bg-[var(--c-surface)] text-[var(--c-ink)] shadow-[var(--c-shadow)]"
                        : "border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] shadow-[var(--c-shadow)] hover:border-[var(--c-accent)]"
                  }`}
                >
                  <div className="min-w-0">
                    <strong className="block truncate text-base font-black">
                      {workout.template.name}
                    </strong>
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold ${
                        workout.status === "COMPLETED" ? "opacity-90" : "text-[var(--c-muted)]"
                      }`}
                    >
                      {workout.status === "COMPLETED" && (
                        <span>
                          Completed · {completedExercises || totalExercises}/{totalExercises} exercises
                        </span>
                      )}
                      {workout.status === "IN_PROGRESS" && (
                        <span className="text-[var(--c-accent)]">
                          In progress · {completedExercises}/{totalExercises} exercises
                        </span>
                      )}
                      {workout.status === "SKIPPED" && <span>Skipped · {totalExercises} exercises</span>}
                      {workout.status === "MISSED" && (
                        <>
                          <span className="text-[var(--c-miss-ink)]">Missed</span>
                          <span>· {totalExercises} exercises</span>
                        </>
                      )}
                      {workout.status === "TODAY" && (
                        <>
                          <span className="text-[var(--c-accent)]">Today</span>
                          <span>· {totalExercises} exercises</span>
                        </>
                      )}
                      {workout.status === "UPCOMING" && (
                        <span>
                          {workout.template.sessionFocus} · {totalExercises} exercises
                        </span>
                      )}
                    </div>
                  </div>

                  {directAction ? (
                    <span className="max-w-20 shrink-0 text-right text-xs font-bold text-[var(--c-accent-text)]">{directAction}</span>
                  ) : workout.status === "COMPLETED" ? (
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
                  );
                })}
                </div>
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
