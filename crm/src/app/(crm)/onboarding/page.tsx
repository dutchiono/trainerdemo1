import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { getViewMode } from "@/lib/view-mode";

function dateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function OnboardingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  const [organization, clients] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: session.user.organizationId }, select: { timezone: true } }),
    prisma.client.findMany({
      where: view.clientView ? { organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : { id: view.previewClientId || "" }) } : { organizationId: session.user.organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);
  return <><PageHeader eyebrow={view.clientView ? "MY COACHING" : "START HERE"} title={view.clientView ? "Onboarding & weekly check-in" : "Onboarding"} description="Set the working agreement, complete the weekly check-in, and maintain athlete goals." /><OnboardingFlow clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} today={dateKey(new Date(), organization.timezone)} lockedClient={view.clientView} /></>;
}
