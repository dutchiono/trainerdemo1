"use client";

import type { WeekDaySlot } from "@/lib/client-experience";

const pendingStatuses = ["IN_PROGRESS", "TODAY", "MISSED", "UPCOMING"] as const;

export function WeekStrip({
  slots,
  selectedDay,
  onSelectDay,
}: {
  slots: WeekDaySlot[];
  selectedDay?: number | null;
  onSelectDay?: (dayNumber: number) => void;
}) {
  return (
    <div className="grid grid-cols-7 gap-1 text-center">
      {slots.map((slot) => {
        const selected = selectedDay === slot.dayNumber;
        const dayStatus = slot.workouts.length <= 1 ? slot.status :
          pendingStatuses.find((status) => slot.workouts.some((workout) => workout.status === status)) ??
          (slot.workouts.every((workout) => workout.status === "COMPLETED") ? "COMPLETED" : "SKIPPED");
        const inner = (
          <>
            <span
              className={`text-[11px] font-bold uppercase ${
                slot.isToday ? "text-[var(--c-accent)]" : "text-[var(--c-muted)]"
              }`}
            >
              {slot.shortDay}
            </span>
            <span
              className={`mt-1.5 grid size-9 place-items-center rounded-full text-sm font-bold transition ${
                dayStatus === "COMPLETED"
                  ? "bg-[var(--c-accent)] text-[var(--c-accent-on)]"
                  : dayStatus === "IN_PROGRESS"
                    ? "border-2 border-[var(--c-accent)] bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]"
                    : dayStatus === "MISSED"
                      ? "border border-[var(--c-miss-border)] bg-[var(--c-miss-bg)] text-[var(--c-miss-ink)]"
                      : dayStatus === "TODAY"
                        ? "border-2 border-[var(--c-accent)] text-[var(--c-accent)]"
                        : slot.isToday
                          ? "text-[var(--c-accent)]"
                          : "text-[var(--c-ink)]"
              } ${selected ? "ring-2 ring-[var(--c-accent)] ring-offset-2 ring-offset-[var(--c-surface)]" : ""}`}
            >
              {dayStatus === "COMPLETED" ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                  <path d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                slot.dayOfMonth
              )}
            </span>
            <span className="mt-1 h-1.5">
              {slot.template && dayStatus !== "COMPLETED" && dayStatus !== "MISSED" && (
                <span className="mx-auto block size-1.5 rounded-full bg-[var(--c-accent)] opacity-70" />
              )}
            </span>
          </>
        );

        if (onSelectDay) {
          return (
            <button
              key={slot.dateKey}
              type="button"
              data-training-date={slot.dateKey}
              data-workout-status={dayStatus}
              onClick={() => onSelectDay(slot.dayNumber)}
              className="flex flex-col items-center rounded-xl py-1 transition hover:bg-[var(--c-surface-muted)]"
            >
              {inner}
            </button>
          );
        }

        return (
          <div key={slot.dateKey} className="flex flex-col items-center py-1">
            {inner}
          </div>
        );
      })}
    </div>
  );
}
