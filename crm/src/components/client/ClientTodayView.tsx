"use client";

import { useState } from "react";
import Link from "next/link";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { DailyCoachingSection } from "@/components/client/DailyCoachingSection";
import { dailyPlanKey, type DailyItem, type DailyEntry, type DailyHistoryEntry } from "@/lib/daily-coaching";
import { feedback } from "@/lib/tactile";
import type { ScheduledWorkout, WeekDaySlot } from "@/lib/client-experience";

type TodayTask = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  cta: string;
  done: boolean;
  tone?: "default" | "warn" | "done";
};

type UpcomingEventItem = { id: string; title: string; timeLabel: string; type: string; reminderDue: boolean };
type GoalItem = { id: string; title: string; horizon: string; measurement: string | null };
function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function ClientTodayView({
  firstName,
  coachName,
  todayLabel,
  hour,
  currentWeek,
  currentWorkoutAssignmentId,
  durationWeeks,
  phaseName,
  phaseGoal,
  todaySlot,
  missedWorkouts,
  tasks,
  latestCoachReply,
  upcomingEvents,
  goals,
  completedThisWeek,
  scheduledThisWeek,
  dailyPlan,
  dailyEntries,
  dailyHistory,
  dayKey,
  canLogDaily,
  showDailyPrivacyNotice,
  showProgramReminderSettings,
  remindersActive,
  hasWorkoutAssignment,
  hasCoachingPlan,
}: {
  firstName: string;
  coachName: string | null;
  todayLabel: string;
  hour: number;
  currentWeek: number;
  currentWorkoutAssignmentId: string | null;
  durationWeeks: number;
  phaseName: string | null;
  phaseGoal: string | null;
  todaySlot: WeekDaySlot | null;
  missedWorkouts: ScheduledWorkout[];
  tasks: TodayTask[];
  latestCoachReply: { reply: string; dateLabel: string } | null;
  upcomingEvents: UpcomingEventItem[];
  goals: GoalItem[];
  completedThisWeek: number;
  scheduledThisWeek: number;
  dailyPlan: { items: DailyItem[]; schedule: string[] };
  dailyEntries: Record<string, DailyEntry>;
  dailyHistory: DailyHistoryEntry[];
  dayKey: string;
  canLogDaily: boolean;
  showDailyPrivacyNotice: boolean;
  showProgramReminderSettings: boolean;
  remindersActive: boolean;
  hasWorkoutAssignment: boolean;
  hasCoachingPlan: boolean;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const pending = tasks.filter((t) => !t.done);
  const firstMissed = missedWorkouts[0] || null;
  const template = todaySlot?.template || null;
  const status = todaySlot?.status;
  const weekPct = scheduledThisWeek > 0 ? Math.round((completedThisWeek / scheduledThisWeek) * 100) : 0;

  const startHref = template
    ? `/workouts/${template.id}?week=${currentWeek}&day=${todaySlot?.sourceDayNumber}${status === "COMPLETED" || template.exercises.length === 0 ? "" : "&mode=log"}`
    : "/workouts";
  const startLabel =
    status === "COMPLETED" || !template?.exercises.length ? "View workout" : status === "IN_PROGRESS" ? "Resume workout" : "Start workout";

  return (
    <div className="space-y-7 pb-4">
      <header className="rise-in flex items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--c-muted)]">
            {todayLabel}
          </p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight text-[var(--c-ink)]">
            {greeting(hour)}, {firstName}
          </h1>
        </div>
        <ThemeToggleButton compact />
      </header>

      {/* Primary action */}
      <section className="rise-in" style={{ animationDelay: "60ms" }}>
        {template ? (
          <>
            <div className="mb-4 flex items-center gap-2 text-xs text-[var(--c-muted)]">
              <span className="rounded-full bg-[var(--c-surface-muted)] px-2.5 py-1 font-semibold">
                Week {currentWeek} of {durationWeeks}
              </span>
              {phaseName && <span className="truncate">{phaseName}</span>}
            </div>
            <h2 className="text-[34px] font-bold leading-[1.05] tracking-tight text-[var(--c-ink)]">
              {template.name}
            </h2>
            <p className="mt-2 text-sm text-[var(--c-muted)]">
              {template.sessionFocus} · {template.exercises.length} exercise
              {template.exercises.length === 1 ? "" : "s"}
            </p>

            <Link
              href={startHref}
              onClick={() => feedback("select")}
              data-no-tactile
              className="mt-6 flex h-[68px] w-full items-center justify-between rounded-[26px] bg-[var(--c-ink)] px-7 text-[var(--c-bg)] shadow-[0_18px_40px_-12px_rgba(42,41,38,0.55)]"
            >
              <span className="text-lg font-semibold tracking-tight">{startLabel}</span>
              <span className="grid size-10 place-items-center rounded-full bg-[var(--c-bg)]/15">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-4">
                  <path d="M8 5.14v14l11-7-11-7z" />
                </svg>
              </span>
            </Link>
            {todaySlot && todaySlot.workouts.length > 1 && (
              <ul aria-label="More workouts today" className="mt-4 space-y-2">
                {todaySlot.workouts.slice(1).map((workout) => {
                  const view = workout.status === "COMPLETED" || workout.template.exercises.length === 0;
                  const action = view ? "View workout" : workout.status === "IN_PROGRESS" ? "Resume workout" : "Start workout";
                  return <li key={`${workout.template.id}:${workout.sourceDayNumber}`}>
                    <Link aria-label={`${action}: ${workout.template.name}`}
                      href={`/workouts/${workout.template.id}?week=${currentWeek}&day=${workout.sourceDayNumber}${view ? "" : "&mode=log"}`}
                      className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] px-4 py-3 text-sm text-[var(--c-ink)]">
                      <span className="font-semibold">{workout.template.name}</span>
                      <span className="shrink-0 text-xs text-[var(--c-muted)]">{action}</span>
                    </Link>
                  </li>;
                })}
              </ul>
            )}
          </>
        ) : (
          <div className="py-6">
            <h2 className="text-[34px] font-bold leading-[1.05] tracking-tight text-[var(--c-ink)]">
              {hasWorkoutAssignment ? "Recovery day" : hasCoachingPlan ? "No workout assigned" : "Program on the way"}
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--c-muted)]">
              {hasWorkoutAssignment
                ? phaseGoal || "No session today. Hydrate, walk, and sleep well."
                : hasCoachingPlan
                  ? "Your other coaching targets are below. Workouts will appear when your coach assigns them."
                  : "Your coach is finishing your program. It will appear here."}
            </p>
            {hasWorkoutAssignment && (
              <Link
                href="/workouts"
                className="mt-5 inline-flex rounded-full bg-[var(--c-surface-muted)] px-5 py-3 text-sm font-semibold text-[var(--c-ink)]"
              >
                Browse this week
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Week progress */}
      {scheduledThisWeek > 0 && (
        <section className="rise-in" style={{ animationDelay: "120ms" }}>
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--c-muted)]">
              This week
            </span>
            <span className="num text-sm font-semibold text-[var(--c-ink)]">
              {completedThisWeek}/{scheduledThisWeek}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--c-surface-muted)]">
            <div
              className="h-full rounded-full bg-[var(--c-ink)] transition-all duration-700"
              style={{ width: `${weekPct}%` }}
            />
          </div>
        </section>
      )}

      <DailyCoachingSection key={dailyPlanKey(dayKey,dailyPlan.items)} dayKey={dayKey} plan={dailyPlan} initialEntries={dailyEntries} history={dailyHistory} canLog={canLogDaily} privacyOff={showDailyPrivacyNotice} />

      {showProgramReminderSettings && (
        <p className="text-sm text-[var(--c-muted)]">
          {remindersActive ? "Want a nudge when something is due?" : "Program reminders are available when your athlete account is active."}{" "}
          <Link href="/profile#notifications" className="font-bold text-[var(--c-ink)] underline underline-offset-2">
            Notification settings
          </Link>
        </p>
      )}

      {/* Needs attention (only when something is pending) */}
      {(firstMissed?.template || pending.length > 0 || latestCoachReply) && (
        <section className="rise-in space-y-2.5" style={{ animationDelay: "240ms" }}>
          {latestCoachReply && (
            <div className="rounded-3xl bg-[var(--c-surface)] p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--c-muted)]">
                  From {coachName || "your coach"}
                </span>
                <span className="text-xs text-[var(--c-muted)]">{latestCoachReply.dateLabel}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--c-ink)]">{latestCoachReply.reply}</p>
            </div>
          )}

          {firstMissed?.template && (
            <Link
              href={
                missedWorkouts.length === 1
                  ? `/workouts/${firstMissed.template.id}?week=${firstMissed.weekNumber}&day=${firstMissed.sourceDayNumber}${firstMissed.assignmentId !== currentWorkoutAssignmentId ? `&date=${firstMissed.dateKey}` : ""}`
                  : "/workouts"
              }
              className="flex items-center justify-between rounded-3xl bg-[var(--c-warn-bg)] px-5 py-4 text-sm text-[var(--c-warn-ink)]"
            >
              <span className="font-medium">
                {missedWorkouts.length === 1 ? "1 missed workout" : `${missedWorkouts.length} missed workouts`} this
                week
              </span>
              <span className="font-semibold">{firstMissed.assignmentId === currentWorkoutAssignmentId ? "Catch up" : "View schedule"}</span>
            </Link>
          )}

          {pending.map((task) => (
            <Link
              key={task.id}
              href={task.href}
              className="flex items-center justify-between gap-3 rounded-3xl bg-[var(--c-surface)] px-5 py-4"
            >
              <div className="min-w-0">
                <strong className="block truncate text-sm font-semibold text-[var(--c-ink)]">
                  {task.title}
                </strong>
                <span className="block truncate text-xs text-[var(--c-muted)]">{task.subtitle}</span>
              </div>
              <span className="shrink-0 rounded-full bg-[var(--c-ink)] px-4 py-2 text-xs font-semibold text-[var(--c-bg)]">
                {task.cta}
              </span>
            </Link>
          ))}
        </section>
      )}

      <section aria-labelledby="athlete-upcoming-title" className="rise-in rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] px-5 py-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 id="athlete-upcoming-title" className="text-sm font-bold text-[var(--c-ink)]">Upcoming appointments</h2>
          <Link href="/coaching?section=training#appointments" className="text-xs font-semibold underline">View agenda</Link>
        </div>
        {upcomingEvents.length === 0 ? (
          <p className="text-sm text-[var(--c-muted)]">No upcoming appointments.</p>
        ) : (
          <ul className="divide-y divide-[var(--c-border)]">
            {upcomingEvents.map((event) => (
              <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                  <strong className="text-sm font-semibold text-[var(--c-ink)]">{event.title}</strong>
                  {event.reminderDue && (
                    <span className="rounded-full bg-[var(--c-warn-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--c-warn-ink)]">Within 24 hours</span>
                  )}
                </div>
                <span className="text-xs text-[var(--c-muted)]">{event.timeLabel}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Everything else lives behind one quiet control */}
      <section className="rise-in" style={{ animationDelay: "300ms" }}>
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className="flex w-full items-center justify-between py-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--c-muted)]"
        >
          <span>Goals and more</span>
          <span className="text-base leading-none">{moreOpen ? "–" : "+"}</span>
        </button>

        {moreOpen && (
          <div className="mt-3 space-y-5">
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <p className="text-xs font-semibold text-[var(--c-muted)]">Goals</p>
                <Link href="/onboarding?step=goals" className="text-xs font-semibold text-[var(--c-ink)]">
                  Edit
                </Link>
              </div>
              {goals.length > 0 ? (
                <ul className="divide-y divide-[var(--c-border)]">
                  {goals.slice(0, 4).map((goal) => (
                    <li key={goal.id} className="py-3">
                      <strong className="block text-sm font-semibold text-[var(--c-ink)]">{goal.title}</strong>
                      <span className="text-xs text-[var(--c-muted)]">
                        {goal.horizon === "FIRST_28_DAYS"
                          ? "First 28 days"
                          : goal.horizon === "MEDIUM_TERM"
                            ? "2 to 3 months"
                            : "Long term"}
                        {goal.measurement ? ` · ${goal.measurement}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[var(--c-muted)]">No goals set yet.</p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
