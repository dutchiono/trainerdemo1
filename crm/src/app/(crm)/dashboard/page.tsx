import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ClientTodayView } from "@/components/client/ClientTodayView";
import { dailyCoachingPlan, latestDailyEntries } from "@/lib/daily-coaching";
import { AlertInbox } from "@/components/AlertInbox";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { getAthleteUpcomingSchedule } from "@/lib/schedule-reminders";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);

  if (view.clientView) {
    const { organization, todayKey, currentWeekMonday, client, programData, workoutCalendar } = await getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
    });

    if (!client) {
      return (
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">My Training</p>
          <h1 className="mt-2 text-2xl font-black">Account setup needed</h1>
          <p className="mt-2 text-sm text-[var(--c-muted)]">
            Your login is active, but it is not linked to an athlete profile yet.
          </p>
        </div>
      );
    }

    const todayLabel = new Intl.DateTimeFormat("en-US", {
      timeZone: organization.timezone,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date());

    const currentWeekSlots = programData?.currentWeekSlots ?? workoutCalendar?.currentWeekSlots ?? [];
    const todaySlot = currentWeekSlots.find((slot) => slot.isToday) || null;
    const plannedWorkouts = currentWeekSlots.flatMap((slot) => slot.workouts);
    const missedWorkouts = plannedWorkouts.filter((workout) => workout.status === "MISSED");
    const scheduledThisWeek = plannedWorkouts.length;
    const completedThisWeek = plannedWorkouts.filter((workout) => workout.status === "COMPLETED").length;

    const latestCheckIn = client.checkIns[0] || null;
    const latestCheckInWeek = latestCheckIn?.weekOf?.toISOString().slice(0, 10) || null;
    const checkedInThisWeek = Boolean(latestCheckInWeek && latestCheckInWeek >= currentWeekMonday);

    const tasks = [
      {
        id: "weekly-checkin",
        title: "Weekly check-in",
        subtitle: checkedInThisWeek
          ? latestCheckIn?.reviewedAt
            ? "Coach reviewed ✓"
            : "Submitted for this week"
          : latestCheckInWeek
            ? `Last submitted ${new Date(`${latestCheckInWeek}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} · Due Sunday`
            : "Due end of day Sunday",
        href: "/check-ins",
        cta: checkedInThisWeek ? "View" : "Start Form",
        done: checkedInThisWeek,
        tone: (checkedInThisWeek ? "done" : "warn") as "done" | "warn",
      },
      ...(!client.onboardingAgreement
        ? [
            {
              id: "onboarding",
              title: "Complete athlete onboarding",
              subtitle: "Review expectations & set goals",
              href: "/onboarding",
              cta: "Start",
              done: false,
              tone: "warn" as const,
            },
          ]
        : [
            {
              id: "onboarding",
              title: "Coach–athlete agreement",
              subtitle: `Signed ${client.onboardingAgreement.acknowledgedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: organization.timezone })}`,
              href: "/onboarding",
              cta: "Review",
              done: true,
              tone: "done" as const,
            },
          ]),
    ];

    const upcomingEvents = getAthleteUpcomingSchedule(client.calendarEvents, new Date(), organization.timezone);

    const latestCoachReply = latestCheckIn?.trainerReply
      ? {
          reply: latestCheckIn.trainerReply,
          dateLabel: (latestCheckIn.reviewedAt || latestCheckIn.submittedAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: organization.timezone,
          }),
        }
      : null;
    const dailyPlan = dailyCoachingPlan(programData, client.nutritionPlan);
    const dailyRows = await prisma.dailyCoachingLog.findMany({
      where: { clientId: client.id, dayKey: todayKey },
      orderBy: { id: "desc" },
      select: { itemKey: true, status: true, actual: true, assignmentId:true, target:true },
    });
    const pastRows = await prisma.dailyCoachingLog.findMany({
      where: { clientId: client.id, dayKey: { lt: todayKey } },
      orderBy: { id: "desc" },
      take: 300,
      select: { dayKey: true, itemKey: true, title: true, target: true, kind: true, status: true, actual: true },
    });
    const dailyHistory = latestDailyEntries(pastRows).sort((a, b) => b.dayKey.localeCompare(a.dayKey) || a.title.localeCompare(b.title));
    const dailyEntries = Object.fromEntries(latestDailyEntries(dailyRows).map(({ itemKey, status, actual, assignmentId, target }) => [itemKey, { status, actual, assignmentId, target }]));

    return (
      <ClientTodayView
        firstName={client.firstName}
        coachName={client.assignedTrainer?.name || null}
        todayLabel={todayLabel}
        hour={Number(
          new Intl.DateTimeFormat("en-US", {
            timeZone: organization.timezone,
            hour: "numeric",
            hour12: false,
          }).format(new Date()),
        ) % 24}
        dailyPlan={dailyPlan}
        dailyEntries={dailyEntries}
        dailyHistory={dailyHistory}
        dayKey={todayKey}
        canLogDaily={session.user.role === "CLIENT" && Boolean(client.optionalCoachingDataOptInAt)}
        showProgramReminderSettings={session.user.role === "CLIENT" && !view.previewClientId}
        remindersActive={client.status === "ACTIVE"}
        hasWorkoutAssignment={Boolean(programData?.workoutAssignmentId)}
        hasCoachingPlan={Boolean(programData) || dailyPlan.items.length > 0}
        showDailyPrivacyNotice={session.user.role === "CLIENT" && !client.optionalCoachingDataOptInAt}
        currentWeek={programData?.currentWeek || 1}
        durationWeeks={programData?.durationWeeks || 1}
        currentWorkoutAssignmentId={programData?.workoutAssignmentId ?? null}
        phaseName={programData?.phaseName || null}
        phaseGoal={programData?.phaseGoal || null}
        todaySlot={todaySlot}
        missedWorkouts={missedWorkouts}
        tasks={tasks}
        latestCoachReply={latestCoachReply}
        upcomingEvents={upcomingEvents}
        goals={client.athleteGoals.map((g) => ({
          id: g.id,
          title: g.title,
          horizon: g.horizon,
          measurement: g.measurement,
        }))}
        completedThisWeek={completedThisWeek}
        scheduledThisWeek={scheduledThisWeek}
      />
    );
  }

  const organizationId = session.user.organizationId;
  const [clients, trainers, upcoming, invoices, openAlerts] = await Promise.all([
    prisma.client.count({ where: { organizationId, status: "ACTIVE" } }),
    prisma.user.count({ where: { organizationId, isActive: true, role: { in: ["OWNER", "ADMIN", "TRAINER", "ASSISTANT"] } } }),
    prisma.calendarEvent.count({ where: { organizationId, startsAt: { gte: new Date() }, status: "SCHEDULED" } }),
    prisma.invoice.findMany({ where: { organizationId }, select: { status: true, totalCents: true, amountPaidCents: true } }),
    prisma.coachAlert.findMany({
      where: { organizationId, status: { not: "RESOLVED" } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);
  const collected = invoices.reduce((sum, invoice) => sum + invoice.amountPaidCents, 0);
  const outstanding = invoices.filter((invoice) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(invoice.status)).reduce((sum, invoice) => sum + invoice.totalCents - invoice.amountPaidCents, 0);
  const cards = [
    { label: "Active clients", value: clients, href: "/clients?status=ACTIVE", detail: "Open active client roster" },
    { label: "Team members", value: trainers, href: "/team?status=active", detail: "Open active team roster" },
    { label: "Upcoming events", value: upcoming, href: "/calendar?scope=upcoming", detail: "Open upcoming schedule" },
    { label: "Collected", value: `$${(collected / 100).toFixed(2)}`, href: "/billing?view=collected", detail: "Open collected payments" },
    { label: "Outstanding", value: `$${(outstanding / 100).toFixed(2)}`, href: "/billing?view=outstanding", detail: "Open outstanding invoices" },
  ];
  return <><PageHeader eyebrow="OVERVIEW" title="Business dashboard" description="Athlete alerts, clients, schedule and billing in one place." /><AlertInbox alerts={openAlerts.map((a) => ({ id: a.id, type: a.type, severity: a.severity, title: a.title, details: a.details, reason: a.reason, bodyArea: a.bodyArea, painLevel: a.painLevel, status: a.status, trainerNote: a.trainerNote, createdAt: a.createdAt.toISOString(), clientId: a.clientId, emailed: Boolean(a.emailedAt) }))} /><section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{cards.map((card) => <Link key={card.label} href={card.href} aria-label={`${card.label}: ${card.value}. ${card.detail}`} className="group rounded-2xl border border-field-line bg-white p-5 transition hover:-translate-y-0.5 hover:border-field-muted hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-field-forest"><p className="text-sm text-field-muted">{card.label}</p><strong className="mt-3 block text-2xl text-field-forest">{card.value}</strong><span className="mt-3 block text-sm font-bold text-field-forest opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">View details</span></Link>)}</section></>;
}
