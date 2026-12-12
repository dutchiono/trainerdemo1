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

export default async function CheckInsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  const [organization, clients, template] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: session.user.organizationId }, select: { timezone: true } }),
    prisma.client.findMany({ where: view.clientView ? { organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : { id: view.previewClientId || "" }) } : { organizationId: session.user.organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } }, select: { id: true, firstName: true, optionalCoachingDataOptInAt: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    prisma.onboardingTemplate.findUnique({ where: { organizationId: session.user.organizationId } }),
  ]);
  return <div className={view.clientView ? "client-stagger space-y-5" : "space-y-5"}><PageHeader eyebrow={view.clientView ? "MY COACHING" : "WEEKLY RECORDS"} title={view.clientView ? "My check-ins" : "Client check-ins"} description="Complete a weekly check-in, reopen any saved week, and review trends over time." /><OnboardingFlow clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}`, optionalDataEnabled: Boolean(client.optionalCoachingDataOptInAt) }))} today={dateKey(new Date(), organization.timezone)} lockedClient={view.clientView} isAthlete={session.user.role === "CLIENT"} checkInOnly template={template ? normalizeOnboardingTemplate(template.content) : defaultOnboardingTemplate} /></div>;
}
