import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { WeekStrip } from "@/components/client/WeekStrip";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import { ClientCoachingCalendar } from "@/components/client/ClientCoachingCalendar";

export default async function CoachingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/workouts");

  const { organization, currentWeekMonday, client, programData } = await getClientWorkspaceData({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    role: session.user.role,
    previewClientId: view.previewClientId,
  });

  if (!client) {
    return (
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
        <h1 className="text-2xl font-black">Coaching</h1>
        <p className="mt-2 text-sm text-[var(--c-muted)]">No athlete profile linked yet.</p>
      </div>
    );
  }

  const currentWeekSlots = programData?.currentWeekSlots || [];
  const completedCount = currentWeekSlots.filter((slot) => slot.status === "COMPLETED").length;
  const scheduledCount = currentWeekSlots.filter((slot) => slot.template).length;

  const latestCheckIn = client.checkIns[0] || null;
  const latestCheckInWeek = latestCheckIn?.weekOf?.toISOString().slice(0, 10) || null;
  const checkedInThisWeek = Boolean(latestCheckInWeek && latestCheckInWeek >= currentWeekMonday);
  const completedTasks = (checkedInThisWeek ? 1 : 0) + (client.onboardingAgreement ? 1 : 0);

  return (
    <div className="client-stagger space-y-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-[var(--c-ink)]">Coaching</h1>
        <ThemeToggleButton compact />
      </header>

      {/* Training (this week) -> taps straight into Image 3 (/workouts) */}
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-base font-black text-[var(--c-ink)]">Training</h2>
            <span className="text-xs font-medium text-[var(--c-muted)]">
              {programData ? `(week ${programData.currentWeek} of ${programData.durationWeeks})` : "(this week)"}
            </span>
          </div>
          {programData && (
            <Link href="/workouts" className="text-xs font-bold text-[var(--c-accent)]">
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

      {programData && <ClientCoachingCalendar
        assignmentId={programData.assignmentId}
        weekNumber={programData.currentWeek}
        slots={programData.currentWeekSlots}
        nutritionLabel={client.nutritionPlan?.caloriesTarget ? `${client.nutritionPlan.caloriesTarget} kcal` : null}
        routines={programData.routines.map((routine) => ({ dayOffset: routine.dayOffset, items: routine.items }))}
      />}

      {/* Tasks */}
      <section>
        <Link
          href="/check-ins"
          className="block rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)] transition hover:border-[var(--c-accent)]"
        >
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <h2 className="text-base font-black text-[var(--c-ink)]">Tasks</h2>
              <span className="text-xs text-[var(--c-muted)]">(this week)</span>
            </div>
            <span className="text-xs font-bold text-[var(--c-accent)]">Open ›</span>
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

      {/* Active Phase & Goals */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">Phase &amp; Goals</h2>
          <div className="flex gap-3">
            <Link href="/roadmap" className="text-xs font-bold text-[var(--c-accent)]">Phase calendar</Link>
            <Link href="/onboarding?step=goals" className="text-xs font-bold text-[var(--c-accent)]">Goals</Link>
          </div>
        </div>

        {programData && (
          <div className="mt-3 rounded-xl bg-[var(--c-surface-muted)] p-3.5">
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--c-accent)]">
              {programData.phaseName}
            </p>
            <p className="mt-1 text-sm text-[var(--c-ink)]">
              {programData.phaseGoal || programData.phaseOverview || programData.programName}
            </p>
          </div>
        )}

        <p className="mt-3 text-sm text-[var(--c-muted)]">
          {client.athleteGoals.length
            ? `${client.athleteGoals.length} active goal${client.athleteGoals.length === 1 ? "" : "s"} tracked across 28-day, medium, and long-term horizons.`
            : "No active goals recorded yet."}
        </p>
      </section>

      {/* Weekly Check-in Metrics (Weight / Sleep / Water / Hunger) */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-base font-black text-[var(--c-ink)]">Check-in Metrics</h2>
            <span className="text-xs text-[var(--c-muted)]">(latest week)</span>
          </div>
          <Link href="/profile" className="text-xs font-bold text-[var(--c-accent)]">
            Trends ›
          </Link>
        </div>

        {latestCheckIn ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">Avg Weight</span>
              <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                {latestCheckIn.averageWeight != null ? `${Number(latestCheckIn.averageWeight)} lb` : "—"}
              </strong>
            </div>
            <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">Weekly Sleep</span>
              <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                {latestCheckIn.sleepHours != null ? `${Number(latestCheckIn.sleepHours)} hrs` : "—"}
              </strong>
            </div>
            <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">Water / day</span>
              <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                {latestCheckIn.waterOunces != null ? `${latestCheckIn.waterOunces} oz` : "—"}
              </strong>
            </div>
            <div className="rounded-xl bg-[var(--c-surface-muted)] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--c-muted)]">Pain / Hunger</span>
              <strong className="mt-1 block text-lg font-black text-[var(--c-ink)]">
                {latestCheckIn.painLevel ?? "—"}/10 · {latestCheckIn.hungerLevel ?? "—"}/5
              </strong>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--c-muted)]">
            Submit your first weekly check-in to start tracking weight, sleep, water, and recovery trends.
          </p>
        )}
      </section>

      {/* Upcoming Coaching Sessions */}
      {client.calendarEvents.length > 0 && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
          <h2 className="text-base font-black text-[var(--c-ink)]">Schedule</h2>
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {client.calendarEvents.slice(0, 4).map((event) => (
              <div key={event.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm">
                <div>
                  <strong className="block font-bold text-[var(--c-ink)]">{event.title}</strong>
                  <span className="text-xs text-[var(--c-muted)]">
                    {event.startsAt.toLocaleString("en-US", {
                      timeZone: organization.timezone,
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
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
