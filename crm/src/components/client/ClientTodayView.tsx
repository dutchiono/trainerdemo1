"use client";

import { useState } from "react";
import Link from "next/link";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { feedback } from "@/lib/tactile";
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

type UpcomingEventItem = { id: string; title: string; timeLabel: string; type: string };
type GoalItem = { id: string; title: string; horizon: string; measurement: string | null };
export type TodayNutrition = {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  water: number | null;
  schedule: string[];
};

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
  nutrition,
  routineItems,
}: {
  firstName: string;
  coachName: string | null;
  todayLabel: string;
  hour: number;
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
  nutrition: TodayNutrition | null;
  routineItems: { id: string; type: string; title: string; target: string | null; instructions: string | null }[];
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const nutritionItems = routineItems.filter((item) => item.type === "NUTRITION");
  const habitItems = routineItems.filter((item) => item.type === "HABIT");
  const pending = tasks.filter((t) => !t.done);
  const firstMissed = missedSlots[0] || null;
  const template = todaySlot?.template || null;
  const status = todaySlot?.status;
  const weekPct = scheduledThisWeek > 0 ? Math.round((completedThisWeek / scheduledThisWeek) * 100) : 0;

  const startHref = template
    ? `/workouts/${template.id}?week=${currentWeek}&mode=log`
    : "/workouts";
  const startLabel =
    status === "COMPLETED" ? "View workout" : status === "IN_PROGRESS" ? "Resume workout" : "Start workout";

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
                <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 size-4">
                  <path d="M8 5.14v14l11-7-11-7z" />
                </svg>
              </span>
            </Link>
          </>
        ) : (
          <div className="py-6">
            <h2 className="text-[34px] font-bold leading-[1.05] tracking-tight text-[var(--c-ink)]">
              {phaseName ? "Recovery day" : "Program on the way"}
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--c-muted)]">
              {phaseGoal ||
                (phaseName
                  ? "No session today. Hydrate, walk, and sleep well."
                  : "Your coach is finishing your program. It will appear here.")}
            </p>
            {phaseName && (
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

      {/* Daily coaching alongside training */}
      <section className="rise-in" style={{ animationDelay: "180ms" }}>
        <h2 className="text-[26px] font-bold tracking-tight text-[var(--c-ink)]">Nutrition &amp; habits</h2>
        <p className="mt-2 text-sm text-[var(--c-muted)]">
          {nutrition || nutritionItems.length || habitItems.length
            ? [nutrition?.calories != null ? `${nutrition.calories} kcal` : nutrition ? "Daily targets" : null, nutritionItems.length ? `${nutritionItems.length} nutrition item${nutritionItems.length === 1 ? "" : "s"}` : null, habitItems.length ? `${habitItems.length} habit${habitItems.length === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")
            : "No nutrition or habits assigned for today."}
        </p>
        <button
          type="button"
          aria-expanded={dailyOpen}
          aria-controls="daily-coaching-details"
          onClick={() => { feedback("select"); setDailyOpen((value) => !value); }}
          data-no-tactile
          className="mt-4 flex h-[68px] w-full items-center justify-between rounded-[26px] bg-[var(--c-ink)] px-7 text-[var(--c-bg)] shadow-[0_18px_40px_-12px_rgba(42,41,38,0.55)]"
        >
          <span className="text-lg font-semibold tracking-tight">{dailyOpen ? "Hide today's plan" : "View today's plan"}</span>
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-[var(--c-bg)]/15">{dailyOpen ? "−" : "+"}</span>
        </button>
        {dailyOpen && (
          <div id="daily-coaching-details" className="mt-3 space-y-3">
            <section className="rounded-3xl bg-[var(--c-surface)] p-5">
              <h3 className="text-base font-bold text-[var(--c-ink)]">Nutrition</h3>
              {nutrition && (
                <>
                  <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {([
                      ["Calories", nutrition.calories, "kcal"],
                      ["Protein", nutrition.protein, "g"],
                      ["Carbs", nutrition.carbs, "g"],
                      ["Fat", nutrition.fat, "g"],
                      ["Water", nutrition.water, "oz"],
                    ] as const).filter(([, value]) => value != null).map(([label, value, unit]) => (
                      <div key={label} className="rounded-xl bg-[var(--c-surface-muted)] p-3">
                        <dt className="text-xs text-[var(--c-muted)]">{label}</dt>
                        <dd className="num font-semibold text-[var(--c-ink)]">{value} {unit}</dd>
                      </div>
                    ))}
                  </dl>
                  {nutrition.schedule.length > 0 && (
                    <ul className="mt-3 space-y-2 text-sm text-[var(--c-ink)]">
                      {nutrition.schedule.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  )}
                </>
              )}
              {nutritionItems.length === 0 && !nutrition && <p className="mt-2 text-sm text-[var(--c-muted)]">No nutrition assigned today.</p>}
              <ul className="mt-3 divide-y divide-[var(--c-border)]">
                {nutritionItems.map((item) => (
                  <li key={item.id} className="py-3">
                    <strong className="block text-sm text-[var(--c-ink)]">{item.title}</strong>
                    {item.target && <p className="text-sm text-[var(--c-muted)]">{item.target}</p>}
                    {item.instructions && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--c-ink)]">{item.instructions}</p>}
                  </li>
                ))}
              </ul>
              <Link href="/coaching?section=nutrition" className="mt-3 inline-block text-sm font-semibold text-[var(--c-accent)]">View weekly nutrition ›</Link>
            </section>
            <section className="rounded-3xl bg-[var(--c-surface)] p-5">
              <h3 className="text-base font-bold text-[var(--c-ink)]">Habits</h3>
              {habitItems.length === 0 ? <p className="mt-2 text-sm text-[var(--c-muted)]">No habits assigned today.</p> : (
                <ul className="mt-3 divide-y divide-[var(--c-border)]">
                  {habitItems.map((item) => (
                    <li key={item.id} className="py-3">
                      <strong className="block text-sm text-[var(--c-ink)]">{item.title}</strong>
                      {item.target && <p className="text-sm text-[var(--c-muted)]">{item.target}</p>}
                      {item.instructions && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--c-ink)]">{item.instructions}</p>}
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/coaching?section=habits" className="mt-3 inline-block text-sm font-semibold text-[var(--c-accent)]">View weekly habits ›</Link>
            </section>
          </div>
        )}
      </section>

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
                missedSlots.length === 1
                  ? `/workouts/${firstMissed.template.id}?week=${currentWeek}`
                  : "/workouts"
              }
              className="flex items-center justify-between rounded-3xl bg-[var(--c-warn-bg)] px-5 py-4 text-sm text-[var(--c-warn-ink)]"
            >
              <span className="font-medium">
                {missedSlots.length === 1 ? "1 missed workout" : `${missedSlots.length} missed workouts`} this
                week
              </span>
              <span className="font-semibold">Catch up</span>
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

      {/* Everything else lives behind one quiet control */}
      <section className="rise-in" style={{ animationDelay: "300ms" }}>
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className="flex w-full items-center justify-between py-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--c-muted)]"
        >
          <span>Schedule and goals</span>
          <span className="text-base leading-none">{moreOpen ? "–" : "+"}</span>
        </button>

        {moreOpen && (
          <div className="mt-3 space-y-5">
            {upcomingEvents.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold text-[var(--c-muted)]">Upcoming</p>
                <div className="divide-y divide-[var(--c-border)]">
                  {upcomingEvents.map((event) => (
                    <div key={event.id} className="flex items-baseline justify-between py-3">
                      <strong className="text-sm font-semibold text-[var(--c-ink)]">{event.title}</strong>
                      <span className="text-xs text-[var(--c-muted)]">{event.timeLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
