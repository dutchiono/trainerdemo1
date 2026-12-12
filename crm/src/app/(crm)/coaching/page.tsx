import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { routineItemsForDay } from "@/lib/daily-coaching";
import { WeekStrip } from "@/components/client/WeekStrip";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { ClientCoachingCalendar } from "@/components/client/ClientCoachingCalendar";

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

  const { organization, currentWeekMonday, client, programData } =
    await getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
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

  const currentWeekSlots = programData?.currentWeekSlots || [];
  const completedCount = currentWeekSlots.filter(
    (slot) => slot.status === "COMPLETED",
  ).length;
  const scheduledCount = currentWeekSlots.filter(
    (slot) => slot.template,
  ).length;

  const latestCheckIn = client.checkIns[0] || null;
  const latestCheckInWeek =
    latestCheckIn?.weekOf?.toISOString().slice(0, 10) || null;
  const checkedInThisWeek = Boolean(
    latestCheckInWeek && latestCheckInWeek >= currentWeekMonday,
  );
  const completedTasks =
    (checkedInThisWeek ? 1 : 0) + (client.onboardingAgreement ? 1 : 0);
  const nutritionSchedule = Array.isArray(client.nutritionPlan?.schedule)
    ? client.nutritionPlan.schedule.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const nutritionTargets = {
    caloriesTarget: client.nutritionPlan?.caloriesTarget ?? null,
    proteinGrams: client.nutritionPlan?.proteinGrams ?? null,
    carbsGrams: client.nutritionPlan?.carbsGrams ?? null,
    fatGrams: client.nutritionPlan?.fatGrams ?? null,
    waterOunces: client.nutritionPlan?.waterOunces ?? null,
    ...programData?.nutritionTargets,
  };
  const itemsForSlot = (
    slot: (typeof currentWeekSlots)[number],
    type: "NUTRITION" | "HABIT",
  ) => {
    if (!programData) return [];
    return routineItemsForDay(programData.currentWeek, slot.dayNumber, currentWeekSlots, programData.routines)
      .filter((item) => item.type === type);
  };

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
                  {programData
                    ? `(week ${programData.currentWeek} of ${programData.durationWeeks})`
                    : "(this week)"}
                </span>
              </div>
              {programData && (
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
              {programData ? (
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

          {programData && (
            <ClientCoachingCalendar
              assignmentId={programData.assignmentId}
              weekNumber={programData.currentWeek}
              slots={programData.currentWeekSlots}
              nutritionLabel={nutritionTargets.caloriesTarget ? `${nutritionTargets.caloriesTarget} kcal` : null}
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

      {section === "nutrition" && (
        <>
          <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-black text-[var(--c-ink)]">
                Daily targets
              </h2>
              <span className="text-xs text-[var(--c-muted)]">
                Coach assigned
              </span>
            </div>
            {nutritionTargets.caloriesTarget ? (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ["Calories", nutritionTargets.caloriesTarget],
                  [
                    "Protein",
                    nutritionTargets.proteinGrams && `${nutritionTargets.proteinGrams}g`,
                  ],
                  [
                    "Carbs",
                    nutritionTargets.carbsGrams && `${nutritionTargets.carbsGrams}g`,
                  ],
                  [
                    "Fat",
                    nutritionTargets.fatGrams && `${nutritionTargets.fatGrams}g`,
                  ],
                  [
                    "Water",
                    nutritionTargets.waterOunces && `${nutritionTargets.waterOunces}oz`,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl bg-[var(--c-surface-muted)] p-3"
                  >
                    <span className="text-[10px] font-black uppercase text-[var(--c-muted)]">
                      {label}
                    </span>
                    <strong className="num mt-1 block text-lg text-[var(--c-ink)]">
                      {value || "—"}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-[var(--c-muted)]">
                Your coach has not assigned nutrition targets yet.
              </p>
            )}
            {nutritionSchedule.length > 0 && (
              <div className="mt-4 border-t border-[var(--c-border)] pt-4">
                <p className="text-xs font-black uppercase tracking-wide text-[var(--c-muted)]">
                  Daily timing
                </p>
                <ul className="mt-2 space-y-2 text-sm text-[var(--c-ink)]">
                  {nutritionSchedule.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
            <h2 className="text-base font-black text-[var(--c-ink)]">
              This week
            </h2>
            <div className="mt-3 divide-y divide-[var(--c-border)]">
              {currentWeekSlots.map((slot) => {
                const items = itemsForSlot(slot, "NUTRITION");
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
                      {items.length ? (
                        items.map((item) => (
                          <div key={item.id} className="mb-2 last:mb-0">
                            <strong className="block text-sm text-[var(--c-ink)]">
                              {item.title}
                            </strong>
                            {item.target && (
                              <span className="text-xs text-[var(--c-muted)]">
                                {item.target}
                              </span>
                            )}
                          </div>
                        ))
                      ) : (
                        <span className="text-sm text-[var(--c-muted)]">
                          Daily targets
                        </span>
                      )}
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
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-black text-[var(--c-ink)]">
              This week’s habits
            </h2>
            <span className="text-xs text-[var(--c-muted)]">
              Moves with your coaching day
            </span>
          </div>
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {currentWeekSlots.map((slot) => {
              const items = itemsForSlot(slot, "HABIT");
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
                    {items.length ? (
                      items.map((item) => (
                        <div
                          key={item.id}
                          className="mb-2 flex items-start gap-2 last:mb-0"
                        >
                          <span className="mt-0.5 size-4 shrink-0 rounded-full border border-[var(--c-border)]" />
                          <div>
                            <strong className="block text-sm text-[var(--c-ink)]">
                              {item.title}
                            </strong>
                            {item.target && (
                              <span className="text-xs text-[var(--c-muted)]">
                                {item.target}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <span className="text-sm text-[var(--c-muted)]">
                        No specific habits
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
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
