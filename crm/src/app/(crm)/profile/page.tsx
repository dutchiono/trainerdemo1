import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { getStripeStatus } from "@/lib/stripe";
import { CoachingPrivacySettings } from "@/components/client/CoachingPrivacySettings";
import { ProgramReminderControl } from "@/components/client/ProgramReminderControl";
import { PwaInstallControl } from "@/components/PwaRegister";
import { ClientProfileView } from "@/components/client/ClientProfileView";
import { clientWorkoutHistory } from "@/lib/client-workout-history";

export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/dashboard");

  const { organization, client, programData } = await getClientWorkspaceData({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    role: session.user.role,
    previewClientId: view.previewClientId,
  });

  const canManageNotifications = session.user.role === "CLIENT" && !view.previewClientId;

  if (!client) {
    return (
      <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
        <h1 className="text-2xl font-black">You</h1>
        <p className="mt-2 text-sm text-[var(--c-muted)]">No athlete profile linked yet.</p>
        <div className="mt-4 space-y-4"><PwaInstallControl /><ProgramReminderControl active={false} preview={!canManageNotifications} /></div>
      </div>
    );
  }

  const workoutHistory = (await clientWorkoutHistory(client.id,10)).map(s=>{
    const templateId=s.assignedWorkoutTemplateId || s.workoutTemplateId || "";
    const template=s.assignedWorkoutTemplate || s.workoutTemplate;
    const dateValue=s.completedAt || s.startedAt;
    const historical=s.programAssignmentId!==programData?.workoutAssignmentId || !templateId || s.sourceDayNumber == null;
    return { id:s.id,templateId,templateName:template?.name || "Workout",weekNumber:s.weekNumber,status:s.status,
      href: historical ? `/workouts?history=${s.id}#workout-history-${s.id}` : `/workouts/${templateId}?week=${s.weekNumber}&day=${s.sourceDayNumber}`,
      dateLabel:dateValue?dateValue.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:organization.timezone}):"Logged",
      completedExercises:s.results.filter(r=>r.completed).length,totalExercises:template?._count.exercises || s.results.length,painLevel:s.painLevel };
  });

  const trends = client.checkIns
    .filter((item) => item.weekOf != null)
    .map((item) => ({
      id: item.id,
      weekOf: item.weekOf!.toISOString(),
      averageWeight: item.averageWeight == null ? null : Number(item.averageWeight),
      hungerLevel: item.hungerLevel ?? null,
      waterOunces: item.waterOunces ?? null,
      sleepHours: item.sleepHours == null ? null : Number(item.sleepHours),
      painLevel: item.painLevel ?? null,
    }));

  const fullName = `${client.firstName} ${client.lastName}`;
  const initials = `${client.firstName[0] || ""}${client.lastName[0] || ""}`.toUpperCase() || "AT";

  return (
    <div className="space-y-5">

    <ClientProfileView
      deviceSettings={<div className="space-y-3"><PwaInstallControl /><ProgramReminderControl active={client.status === "ACTIVE"} preview={!canManageNotifications} /></div>}
      privacySettings={canManageNotifications && <CoachingPrivacySettings initialEnabled={Boolean(client.optionalCoachingDataOptInAt)} />}
      fullName={fullName}
      initials={initials}
      email={client.email}
      coachName={client.assignedTrainer?.name || null}
      programName={programData?.programName || null}
      onboardingSigned={Boolean(client.onboardingAgreement)}
      isPreview={session.user.role !== "CLIENT"}
      trends={trends}
      workoutHistory={workoutHistory}
      goals={client.athleteGoals.map((g) => ({
        id: g.id,
        horizon: g.horizon,
        title: g.title,
        measurement: g.measurement,
      }))}
      invoices={client.invoices.map((inv) => ({
        id: inv.id,
        number: inv.number,
        status: inv.status,
        totalCents: inv.totalCents,
        amountPaidCents: inv.amountPaidCents,
        publicToken: inv.publicToken,
        summary: inv.lineItems.map((l) => l.description).join(", "),
      }))}
      subscriptions={client.subscriptions.map((sub) => ({
        id: sub.id,
        planName: sub.planName,
        status: sub.status,
        interval: sub.interval,
        amountCents: sub.amountCents,
        publicToken: sub.publicToken,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      }))}
      canManageBillingPortal={
        getStripeStatus().configured &&
        Boolean(
          client.stripeCustomerId ||
            client.subscriptions.some((sub) => Boolean(sub.stripeCustomerId)),
        )
      }
    />
    </div>
  );
}
