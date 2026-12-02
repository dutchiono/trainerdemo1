"use client";

import { useState } from "react";
import Link from "next/link";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import type { WeekDaySlot } from "@/lib/client-experience";

type TodayTask = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  cta: string;
  done: boolean;
  tone?: "default" | "warn" | "done";
};

type UpcomingEventItem = {
  id: string;
  title: string;
  timeLabel: string;
  type: string;
};

type GoalItem = {
  id: string;
  title: string;
  horizon: string;
  measurement: string | null;
};

export function ClientTodayView({
  firstName,
  coachName,
  todayLabel,
  currentWeek,
  durationWeeks,
  phaseName,
  phaseGoal,
  todaySlot,
  missedSlots,
  tasks,
  latestCoachReply,
  upcomingEvents,
  goals,
  completedThisWeek,
  scheduledThisWeek,
}: {
  firstName: string;
  coachName: string | null;
  todayLabel: string;
  currentWeek: number;
  durationWeeks: number;
  phaseName: string | null;
  phaseGoal: string | null;
  todaySlot: WeekDaySlot | null;
  missedSlots: WeekDaySlot[];
  tasks: TodayTask[];
  latestCoachReply: { reply: string; dateLabel: string } | null;
  upcomingEvents: UpcomingEventItem[];
  goals: GoalItem[];
  completedThisWeek: number;
  scheduledThisWeek: number;
}) {
  const [dismissedMissed, setDismissedMissed] = useState(false);

  const completedTasks = tasks.filter((t) => t.done).length;
  const firstMissed = missedSlots[0] || null;
  const missedDayNames: Record<string, string> = {
    MON: "Monday",
    TUE: "Tuesday",
    WED: "Wednesday",
    THU: "Thursday",
    FRI: "Friday",
    SAT: "Saturday",
    SUN: "Sunday",
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-[#132018] text-sm font-black tracking-tight text-[#c9efad] shadow-sm">
            JT
          </span>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--c-accent)]">
              {todayLabel}
            </p>
            <p className="text-xs text-[var(--c-muted)]">
              {coachName ? `Coach ${coachName}` : "Athlete workspace"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggleButton compact />
          <Link
            href="/coaching"
            aria-label="Open coaching calendar"
            className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] transition hover:border-[var(--c-accent)]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4" />
              <path d="M8 2v4" />
              <path d="M3 10h18" />
            </svg>
          </Link>
        </div>
      </header>

      {/* Greeting */}
      <div className="pt-1">
        <h1 className="text-3xl font-black tracking-tight text-[var(--c-ink)]">
          Hello, {firstName}!
        </h1>
        {phaseName && (
          <p className="mt-1 text-sm text-[var(--c-muted)]">
            {phaseName} · Week {currentWeek} of {durationWeeks}
            {scheduledThisWeek > 0 ? ` · ${completedThisWeek}/${scheduledThisWeek} workouts done` : ""}
          </p>
        )}
      </div>

      {/* Hero Today Card */}
      {todaySlot?.template ? (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#16281c] via-[#1f3b28] to-[#2e5739] p-6 text-white shadow-lg">
          <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-[#c9efad]/10 blur-2xl" />
          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-[0.16em] text-[#c9efad]">
                Today&apos;s Training · {todaySlot.template.sessionFocus}
              </span>
              {todaySlot.status === "COMPLETED" && (
                <span className="rounded-full bg-[#c9efad] px-2.5 py-0.5 text-[11px] font-black text-[#122017]">
                  Completed ✓
                </span>
              )}
              {todaySlot.status === "IN_PROGRESS" && (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  In progress
                </span>
              )}
            </div>

            <h2 className="mt-2.5 text-2xl font-black tracking-tight">
              {todaySlot.template.name}
            </h2>
            <p className="mt-1 text-sm text-white/75">
              {todaySlot.template.exercises.length} exercise{todaySlot.template.exercises.length === 1 ? "" : "s"}
              {todaySlot.template.purpose ? ` · ${todaySlot.template.purpose}` : ""}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link
                href={`/workouts/${todaySlot.template.id}?week=${currentWeek}${todaySlot.status === "IN_PROGRESS" ? "&mode=log" : ""}`}
                className="inline-flex items-center gap-2 rounded-full bg-[#c9efad] px-5 py-2.5 text-sm font-black text-[#122017] shadow-sm transition hover:bg-[#daf6c5]"
              >
                {todaySlot.status === "COMPLETED"
                  ? "View Logged Workout"
                  : todaySlot.status === "IN_PROGRESS"
                    ? "Resume Workout"
                    : "Start Workout"}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>
              <Link
                href="/workouts"
                className="rounded-full border border-white/20 px-4 py-2.5 text-xs font-bold text-white/85 transition hover:bg-white/10"
              >
                Full week
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#4d5c66] via-[#5d6e78] to-[#3c4b54] p-6 text-white shadow-lg">
          <div className="pointer-events-none absolute -right-8 -top-8 size-36 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-white/75">
              {phaseName ? "Rest Day" : "Getting Started"}
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight">
              {phaseName ? "Today's checklist: Recover" : "Your program is on the way"}
            </h2>
            <p className="mt-1.5 text-sm text-white/80">
              {phaseGoal || "Take time to recharge, hydrate, and prepare for your next training session."}
            </p>
            {phaseName && (
              <Link
                href="/workouts"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
              >
                Browse this week&apos;s workouts →
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Missed Workout Catch-Up Banner */}
      {!dismissedMissed && firstMissed?.template && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--c-miss-border)] bg-[var(--c-miss-bg)] px-4 py-3.5 text-sm text-[var(--c-ink)]">
          <p className="leading-snug">
            <span aria-hidden="true" className="mr-1.5">👉</span>
            You missed{" "}
            <Link
              href={
                missedSlots.length === 1
                  ? `/workouts/${firstMissed.template.id}?week=${currentWeek}`
                  : "/workouts"
              }
              className="font-bold text-[var(--c-miss-ink)] underline underline-offset-2"
            >
              {missedSlots.length === 1 ? "1 workout" : `${missedSlots.length} workouts`}
            </Link>{" "}
            from {missedDayNames[firstMissed.threeLetterDay] || firstMissed.threeLetterDay}
          </p>
          <button
            type="button"
            onClick={() => setDismissedMissed(true)}
            aria-label="Dismiss missed workout notice"
            className="shrink-0 rounded-full p-1 text-[var(--c-muted)] transition hover:bg-black/5 hover:text-[var(--c-ink)]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-4">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Coach Feedback Banner (when coach has replied to latest check-in) */}
      {latestCoachReply && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
              Coach feedback
            </span>
            <span className="text-xs text-[var(--c-muted)]">{latestCoachReply.dateLabel}</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[var(--c-ink)]">{latestCoachReply.reply}</p>
        </section>
      )}

      {/* Tasks Card */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">
            Tasks ({completedTasks}/{tasks.length})
          </h2>
          <Link href="/onboarding" className="text-xs font-bold text-[var(--c-accent)]">
            View all
          </Link>
        </div>

        <div className="mt-4 divide-y divide-[var(--c-border)]">
          {tasks.map((task) => (
            <div key={task.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-xl ${
                    task.done
                      ? "bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]"
                      : "bg-[var(--c-surface-muted)] text-[var(--c-muted)]"
                  }`}
                >
                  {task.done ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <path d="M9 11l3 3L22 4" />
                      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                    </svg>
                  )}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-sm font-bold text-[var(--c-ink)]">
                    {task.title}
                  </strong>
                  <span
                    className={`block text-xs ${
                      task.tone === "warn" ? "font-semibold text-[var(--c-warn-ink)]" : "text-[var(--c-muted)]"
                    }`}
                  >
                    {task.subtitle}
                  </span>
                </div>
              </div>
              <Link
                href={task.href}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  task.done
                    ? "bg-[var(--c-surface-muted)] text-[var(--c-muted)]"
                    : "bg-[var(--c-accent-soft)] text-[var(--c-accent-text)] hover:opacity-85"
                }`}
              >
                {task.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Upcoming Schedule (only shown if there are upcoming events) */}
      {upcomingEvents.length > 0 && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-[var(--c-ink)]">Upcoming schedule</h2>
            <span className="text-xs font-semibold text-[var(--c-muted)]">
              Next {upcomingEvents.length}
            </span>
          </div>
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {upcomingEvents.map((event) => (
              <div key={event.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                <div>
                  <strong className="block text-sm font-bold text-[var(--c-ink)]">{event.title}</strong>
                  <span className="text-xs text-[var(--c-muted)]">{event.timeLabel}</span>
                </div>
                <span className="rounded-full bg-[var(--c-surface-muted)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">
                  {event.type.replaceAll("_", " ")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Goals Snapshot */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">Active goals</h2>
          <Link href="/onboarding?step=goals" className="text-xs font-bold text-[var(--c-accent)]">
            Update
          </Link>
        </div>
        {goals.length > 0 ? (
          <ul className="mt-3 space-y-2.5">
            {goals.slice(0, 3).map((goal) => (
              <li
                key={goal.id}
                className="flex items-start gap-2.5 rounded-xl bg-[var(--c-surface-muted)] px-3.5 py-2.5 text-sm"
              >
                <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--c-accent)]" />
                <div className="min-w-0">
                  <strong className="block font-bold text-[var(--c-ink)]">{goal.title}</strong>
                  <span className="text-xs text-[var(--c-muted)]">
                    {goal.horizon === "FIRST_28_DAYS"
                      ? "First 28 days"
                      : goal.horizon === "MEDIUM_TERM"
                        ? "2–3 months"
                        : "Long-term"}
                    {goal.measurement ? ` · ${goal.measurement}` : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--c-muted)]">
            Set your 28-day and long-term goals during onboarding so they stay front and center here.
          </p>
        )}
      </section>
    </div>
  );
}
