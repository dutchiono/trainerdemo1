import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { getViewMode } from "@/lib/view-mode";
import { defaultOnboardingTemplate, normalizeOnboardingTemplate } from "@/data/onboarding-template";

function dateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  const query = await searchParams;
  const [organization, clients, template] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: session.user.organizationId }, select: { timezone: true } }),
    prisma.client.findMany({
      where: view.clientView ? { organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : { id: view.previewClientId || "" }) } : { organizationId: session.user.organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } },
      select: { id: true, firstName: true, lastName: true, onboardingAgreement: { select: { id: true } } },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.onboardingTemplate.findUnique({ where: { organizationId: session.user.organizationId } }),
  ]);

  const initialStep =
    query.step === "checkin"
      ? 1
      : query.step === "goals"
        ? 2
        : query.step === "review"
          ? 3
          : view.clientView && clients[0]?.onboardingAgreement
            ? 1
            : 0;

  if (view.clientView) {
    return (
      <div className="space-y-4">
        <header>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">
            Check-in &amp; Onboarding
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-[var(--c-ink)]">
            Weekly check-in
          </h1>
          <p className="mt-1 text-sm text-[var(--c-muted)]">
            Reflect on your week, track trends, and keep your goals and coaching agreement updated.
          </p>
        </header>
        <OnboardingFlow
          clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))}
          today={dateKey(new Date(), organization.timezone)}
          lockedClient
          initialStep={initialStep}
          template={template ? normalizeOnboardingTemplate(template.content) : defaultOnboardingTemplate}
        />
      </div>
    );
  }

  return <><PageHeader eyebrow="CLIENT RECORDS" title="Client onboarding" description="Apply the shared onboarding setup, collect weekly records, and maintain athlete goals." /><OnboardingFlow clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} today={dateKey(new Date(), organization.timezone)} lockedClient={false} initialStep={initialStep} template={template ? normalizeOnboardingTemplate(template.content) : defaultOnboardingTemplate} /></>;
}
