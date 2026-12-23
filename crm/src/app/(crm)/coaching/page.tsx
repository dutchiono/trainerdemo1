import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getViewMode } from "@/lib/view-mode";
import { habitDaysLabel } from "@/lib/habit-schedule";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { nutritionFields } from "@/lib/template-nutrition-targets";
import { dailyCoachingPlan, latestDailyEntries, dailyPlanKey } from "@/lib/daily-coaching";
import { prisma } from "@/lib/prisma";
import { DailyCoachingSection } from "@/components/client/DailyCoachingSection";
import { WeekStrip } from "@/components/client/WeekStrip";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { ClientCoachingCalendar } from "@/components/client/ClientCoachingCalendar";
import { effectiveAssignmentSelect } from "@/lib/effective-assignments";
import { ownsMovableDate } from "@/lib/coaching-day-move";

export default async function CoachingPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/workouts");
  const query = await searchParams;
  const section = (
    ["training", "nutrition", "habits"].includes(query.section || "")
      ? query.section
      : "training"
  ) as "training" | "nutrition" | "habits";

  const { organization, currentWeekMonday, client, programData, todayKey, workoutCalendar, nutritionWeekTargets } =
    await getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
      includeHabitSchedule: section === "habits",
      includeNutritionHistory: section !== "habits",
    });

  if (!client) {
    return (
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
        <h1 className="text-2xl font-black">Coaching</h1>
        <p className="mt-2 text-sm text-[var(--c-muted)]">
          No athlete profile linked yet.
        </p>
      </div>
    );
  }

  const currentWeekSlots = programData?.currentWeekSlots ?? workoutCalendar?.currentWeekSlots ?? [];
  const moveIdentities = session.user.role==="CLIENT" && programData?.workoutAssignmentId ? await prisma.programAssignment.findMany({where:{clientId:client.id},select:effectiveAssignmentSelect}) : [];
  const movableDates = programData?.workoutAssignmentId ? currentWeekSlots.filter(slot=>ownsMovableDate(moveIdentities,programData.workoutAssignmentId!,slot.dateKey,todayKey)).map(slot=>slot.dateKey) : [];
  const scheduledWorkouts=currentWeekSlots.flatMap(slot=>slot.workouts);
  const completedCount=scheduledWorkouts.filter(workout=>workout.status==="COMPLETED").length;
  const scheduledCount=scheduledWorkouts.length;

  const latestCheckIn = client.checkIns[0] || null;
  const latestCheckInWeek =
    latestCheckIn?.weekOf?.toISOString().slice(0, 10) || null;
  const checkedInThisWeek = Boolean(
    latestCheckInWeek && latestCheckInWeek >= currentWeekMonday,
  );
  const completedTasks =
    (checkedInThisWeek ? 1 : 0) + (client.onboardingAgreement ? 1 : 0);
  const logKind = section === "training" ? null : section === "nutrition" ? "NUTRITION" : "HABIT";
  const fullDailyPlan = logKind && dailyCoachingPlan(programData, client.nutritionPlan);
  const dailyPlan = fullDailyPlan && {
    items: fullDailyPlan.items.filter((item) => item.kind === logKind),
    schedule: logKind === "NUTRITION" ? fullDailyPlan.schedule : [],
  };
  const dayRows = logKind ? await prisma.dailyCoachingLog.findMany({
    where: { clientId: client.id, dayKey: todayKey, kind: logKind },
    orderBy: { id: "desc" },
    select: { itemKey: true, status: true, actual: true, assignmentId:true, target:true },
  }) : [];
  const dailyEntries = Object.fromEntries(latestDailyEntries(dayRows).map(({ itemKey, status, actual, assignmentId, target }) => [itemKey, { status, actual, assignmentId, target }]));
  const weeklyNutrition = section === "nutrition" ? nutritionFields.flatMap((field, index) => {
    const [title, unit] = [["Calories", "kcal"], ["Protein", "g"], ["Carbs", "g"], ["Fat", "g"], ["Water", "oz"]][index];
    const targets = nutritionWeekTargets ?? programData?.nutritionTargetsByDate ?? {};
    const weeklySlots = programData?.currentWeekSlots ?? Object.keys(targets).sort().map(dateKey => ({
      dateKey, dayOfMonth: Number(dateKey.slice(8,10)),
      threeLetterDay: new Intl.DateTimeFormat("en-US",{ weekday:"short", timeZone:"UTC" }).format(new Date(dateKey + "T12:00:00Z")).toUpperCase(),
    }));
    const ranges: { first: (typeof weeklySlots)[number]; last: (typeof weeklySlots)[number]; value: number | null | undefined }[] = [];
    for (const slot of weeklySlots) {
      const value = targets[slot.dateKey]?.[field];
      const previous = ranges.at(-1);
      if (previous && previous.value === value) previous.last = slot;
      else ranges.push({ first: slot, last: slot, value });
    }
    if (!ranges.some(({ value }) => value !== null)) return [];
    const dayLabel = (slot: (typeof weeklySlots)[number]) => `${slot.threeLetterDay} ${slot.dayOfMonth}`;
    return [{ field, title, groups: ranges.map(({ first, last, value }) => ({
      date: first.dateKey,
      through: last.dateKey,
      label: first.dateKey === last.dateKey ? dayLabel(first) : `${dayLabel(first)}–${dayLabel(last)}`,
      value: value === undefined ? "Historical target unavailable" : value === null ? "Not set" : `${value} ${unit}`,
    })) }];
  }) : [];
  const habitDateLabel = (date: string) => new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T12:00:00Z"));
  const hasMixedNutritionTargets = weeklyNutrition.some(({ groups }) => groups.length > 1);
  const hasUnknownNutritionTargets = weeklyNutrition.some(({ groups }) => groups.some(({ value }) => value === "Historical target unavailable"));

  const itemsForSlot = (
    slot: (typeof currentWeekSlots)[number],
    type: "NUTRITION" | "HABIT",
  ) => {
    if (!programData) return [];
    return (programData.routinesByDate[slot.dateKey] ?? [])
      .filter((item) => item.type === type);
  };

  const scheduledNutrition = section === "nutrition"
    ? currentWeekSlots.map((slot) => ({ slot, items: itemsForSlot(slot, "NUTRITION") })).filter(({ items }) => items.length > 0)
    : [];

  return (
    <div className="client-stagger space-y-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-[var(--c-ink)]">
          Coaching
        </h1>
        <ThemeToggleButton compact />
      </header>

      <nav
        aria-label="Coaching sections"
        className="grid grid-cols-3 rounded-full bg-[var(--c-surface-muted)] p-1"
      >
        {(
          [
            ["training", "Training"],
            ["nutrition", "Nutrition"],
            ["habits", "Habits"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={`/coaching?section=${key}`}
            className={`rounded-full px-3 py-2 text-center text-sm font-black transition ${section === key ? "bg-[var(--c-ink)] text-[var(--c-bg)] shadow-sm" : "text-[var(--c-muted)]"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {/* Training (this week) -> taps straight into Image 3 (/workouts) */}
      {section === "training" && (
        <>
          <section>
            <div className="mb-2 flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <h2 className="text-base font-black text-[var(--c-ink)]">
                  Training
                </h2>
                <span className="text-xs font-medium text-[var(--c-muted)]">
                  {programData?.workoutAssignmentId
                    ? `(week ${programData.currentWeek} of ${programData.durationWeeks})`
                    : "(this week)"}
                </span>
              </div>
              {workoutCalendar && (
                <Link
                  href="/workouts"
                  className="text-xs font-bold text-[var(--c-accent)]"
                >
                  Open plan ›
                </Link>
              )}
            </div>

            <Link
              href="/workouts"
              className="block rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)] transition hover:border-[var(--c-accent)]"
            >
              {workoutCalendar ? (
                <>
                  <WeekStrip slots={currentWeekSlots} />
                  <div className="mt-3 border-t border-[var(--c-border)] pt-3 text-center text-sm text-[var(--c-muted)]">
                    {completedCount === 0
                      ? `${scheduledCount} workout${scheduledCount === 1 ? "" : "s"} scheduled this week — tap to open`
                      : completedCount >= scheduledCount
                        ? `All ${scheduledCount} workouts completed this week!`
                        : `You completed ${completedCount} of ${scheduledCount} workout${scheduledCount === 1 ? "" : "s"}, keep going!`}
                  </div>
                </>
              ) : (
                <p className="py-3 text-center text-sm text-[var(--c-muted)]">
                  No active workout program assigned yet.
                </p>
              )}
            </Link>
          </section>

          {programData?.workoutAssignmentId && (
            <ClientCoachingCalendar
              assignmentId={programData.workoutAssignmentId}
              weekNumber={programData.currentWeek}
              movableDates={movableDates}
              slots={programData.currentWeekSlots}
              nutritionByDate={programData.nutritionTargetsByDate}
              routinesByDate={programData.routinesByDate}
              routines={programData.routines.map((routine) => ({
                dayOffset: routine.dayOffset,
                items: routine.items,
              }))}
            />
          )}

          <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-[var(--c-ink)]">
                Phase &amp; Goals
              </h2>
              <div className="flex gap-3">
                <Link
                  href="/roadmap"
                  className="text-xs font-bold text-[var(--c-accent)]"
                >
                  Phase calendar
                </Link>
                <Link
                  href="/onboarding?step=goals"
                  className="text-xs font-bold text-[var(--c-accent)]"
                >
                  Goals
                </Link>
              </div>
            </div>
            {programData && (
              <div className="mt-3 rounded-xl bg-[var(--c-surface-muted)] p-3.5">
                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
                  {programData.phaseName}
                </p>
                <p className="mt-1 text-sm text-[var(--c-ink)]">
                  {programData.phaseGoal ||
                    programData.phaseOverview ||
                    programData.programName}
                </p>
              </div>
            )}
            <p className="mt-3 text-sm text-[var(--c-muted)]">
              {client.athleteGoals.length
                ? `${client.athleteGoals.length} active goal${client.athleteGoals.length === 1 ? "" : "s"}.`
                : "No active goals recorded yet."}
            </p>
          </section>
        </>
      )}

      {logKind && dailyPlan && (
        <DailyCoachingSection key={logKind+":"+dailyPlanKey(todayKey,dailyPlan.items)}
          dayKey={todayKey}
          kindFilter={logKind}
          plan={dailyPlan}
          initialEntries={dailyEntries}
          history={[]}
          canLog={session.user.role === "CLIENT" && Boolean(client.optionalCoachingDataOptInAt)}
          privacyOff={session.user.role === "CLIENT" && !client.optionalCoachingDataOptInAt}
        />
      )}

      {section === "nutrition" && (
        <>
          <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
            <h2 className="text-base font-black text-[var(--c-ink)]">
              This week
            </h2>
            {weeklyNutrition.length > 0 && (
              <section aria-label="Daily nutrition targets" className="mt-3 rounded-xl bg-[var(--c-surface-muted)] p-3">
                <h3 className="text-sm font-bold text-[var(--c-ink)]">Daily nutrition targets</h3>
                <p className="mt-1 text-xs text-[var(--c-muted)]">
                  {hasUnknownNutritionTargets ? "Some earlier targets were not recorded. Dates are shown below." : hasMixedNutritionTargets ? "Some targets change during this week. Dates are shown below." : "These targets apply each day this week."}
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {weeklyNutrition.map(({ field, title, groups }) => (
                    <div key={field} data-testid={`weekly-nutrition-${field}`}>
                      <dt className="text-xs text-[var(--c-muted)]">{title}</dt>
                      {groups.map(({ date, through, label, value }) => (
                        <dd key={date} data-nutrition-from={date} data-nutrition-through={through} className="text-sm font-semibold text-[var(--c-ink)]">
                          {groups.length > 1 && <span className="block text-xs font-normal text-[var(--c-muted)]">{label}</span>}
                          <span>{value}</span>
                        </dd>
                      ))}
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <h3 className="mt-4 text-sm font-bold text-[var(--c-ink)]">Extra scheduled nutrition items</h3>
            <div className="mt-3 divide-y divide-[var(--c-border)]">
              {scheduledNutrition.length === 0 && (
                <p className="text-sm text-[var(--c-muted)]">No extra items scheduled this week.</p>
              )}
              {scheduledNutrition.map(({ slot, items }) => {
                return (
                  <div
                    key={slot.dateKey}
                    className="grid grid-cols-[52px_1fr] gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <strong className="block text-xs text-[var(--c-ink)]">
                        {slot.threeLetterDay}
                      </strong>
                      <span className="num text-xs text-[var(--c-muted)]">
                        {slot.dayOfMonth}
                      </span>
                    </div>
                    <div>
                      {items.map((item) => (
                        <div key={item.id} className="mb-2 last:mb-0">
                          <strong className="block text-sm text-[var(--c-ink)]">{item.title}</strong>
                          {item.target && <span className="text-xs text-[var(--c-muted)]">{item.target}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {section === "habits" && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
          <h2 className="text-base font-black text-[var(--c-ink)]">Habit schedule</h2>
          <p className="mt-1 text-xs text-[var(--c-muted)]">Only habits due today appear above. Open a habit to see its scheduled days and target changes.</p>
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {(programData?.habitSchedule ?? []).map((habit) => (
              <details key={habit.key} className="py-3">
                <summary className="cursor-pointer text-sm font-bold text-[var(--c-ink)]">
                  {habit.title}{habit.target && <span className="ml-2 font-normal text-[var(--c-muted)]">{habit.target}</span>}
                  {habit.nextDate && <span className="ml-2 font-normal text-[var(--c-muted)]">Next: <time dateTime={habit.nextDate}>{habitDateLabel(habit.nextDate)}</time></span>}
                </summary>
                <ul className="mt-2 space-y-2 pl-4 text-sm text-[var(--c-muted)]">
                  {habit.blocks.map((block) => (
                    <li key={block.from}>
                      <strong className="text-[var(--c-ink)]">{block.from === block.to ? `Week ${block.from}` : `Weeks ${block.from}–${block.to}`}</strong>
                      {block.patterns.map(({ days, target, instructions }) => (
                        <div key={JSON.stringify([target, instructions])}>
                          {habitDaysLabel(days)}{target ? ` · ${target}` : ""}
                          {instructions && <p>{instructions}</p>}
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
            {!programData?.habitSchedule?.length && <p className="py-2 text-sm text-[var(--c-muted)]">No habits are scheduled.</p>}
          </div>
        </section>
      )}

      {/* Tasks */}
      {section === "habits" && (
        <section>
          <Link
            href="/check-ins"
            className="block rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)] transition hover:border-[var(--c-accent)]"
          >
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <h2 className="text-base font-black text-[var(--c-ink)]">
                  Tasks
                </h2>
                <span className="text-xs text-[var(--c-muted)]">
                  (this week)
                </span>
              </div>
              <span className="text-xs font-bold text-[var(--c-accent)]">
                Open ›
              </span>
            </div>
            <p className="mt-2.5 text-sm text-[var(--c-ink)]">
              You completed <strong>{completedTasks}/2</strong> coaching tasks
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span
                className={`rounded-full px-3 py-1 font-bold ${
                  checkedInThisWeek
                    ? "bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]"
                    : "bg-[var(--c-warn-bg)] text-[var(--c-warn-ink)]"
                }`}
              >
                Weekly check-in: {checkedInThisWeek ? "Done" : "Due Sunday"}
              </span>
              <span
                className={`rounded-full px-3 py-1 font-bold ${
                  client.onboardingAgreement
                    ? "bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]"
                    : "bg-[var(--c-warn-bg)] text-[var(--c-warn-ink)]"
                }`}
              >
                Onboarding: {client.onboardingAgreement ? "Signed" : "Pending"}
              </span>
            </div>
          </Link>
        </section>
      )}

      {/* Weekly Check-in Metrics (Weight / Sleep / Water / Hunger) */}
      {section === "habits" && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-1.5">
              <h2 className="text-base font-black text-[var(--c-ink)]">
                Check-in Metrics
              </h2>
              <span className="text-xs text-[var(--c-muted)]">
                (latest week)
              </span>
            </div>
            <Link
              href="/profile"
              className="text-xs font-bold text-[var(--c-accent)]"
            >
              Trends ›
            </Link>
          </div>

          {latestCheckIn ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">
                  Avg Weight
                </span>
                <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                  {latestCheckIn.averageWeight != null
                    ? `${Number(latestCheckIn.averageWeight)} lb`
                    : "—"}
                </strong>
              </div>
              <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">
                  Weekly Sleep
                </span>
                <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                  {latestCheckIn.sleepHours != null
                    ? `${Number(latestCheckIn.sleepHours)} hrs`
                    : "—"}
                </strong>
              </div>
              <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">
                  Water / day
                </span>
                <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                  {latestCheckIn.waterOunces != null
                    ? `${latestCheckIn.waterOunces} oz`
                    : "—"}
                </strong>
              </div>
              <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">
                  Pain / Hunger
                </span>
                <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                  {latestCheckIn.painLevel ?? "—"}/10 ·{" "}
                  {latestCheckIn.hungerLevel ?? "—"}/5
                </strong>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--c-muted)]">
              Submit your first weekly check-in to start tracking weight, sleep,
              water, and recovery trends.
            </p>
          )}
        </section>
      )}

      {/* Upcoming Coaching Sessions */}
      {section === "training" && (
        <section id="appointments" className="scroll-mt-24 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
          <h2 className="text-base font-black text-[var(--c-ink)]">Upcoming appointments</h2>
          <p className="mt-1 text-xs text-[var(--c-muted)]">Coaching timezone: {organization.timezone}</p>
          {client.calendarEvents.length === 0 && <p className="mt-3 text-sm text-[var(--c-muted)]">No appointments scheduled yet.</p>}
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {client.calendarEvents.map((event) => (
              <div
                key={event.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm"
              >
                <div>
                  <strong className="block font-bold text-[var(--c-ink)]">
                    {event.title}
                  </strong>
                  <span className="text-xs text-[var(--c-muted)]">
                    {new Intl.DateTimeFormat("en-US", {
                      timeZone: organization.timezone,
                      weekday: "short", month: "short", day: "numeric", year: "numeric",
                      hour: "numeric", minute: "2-digit",
                    }).formatRange(event.startsAt, event.endsAt)}
                  </span>
                </div>
                <span className="rounded-full bg-[var(--c-surface-muted)] px-2.5 py-1 text-[11px] font-bold uppercase text-[var(--c-muted)]">
                  {event.type.replaceAll("_", " ")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
