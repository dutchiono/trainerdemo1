import { requiresAthleteInvite } from "@/lib/athlete-pilot";
import { canSimulateStripePayment } from "@/lib/payment-simulation";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { getViewMode } from "@/lib/view-mode";
import { getStripeStatus } from "@/lib/stripe";
import { defaultOnboardingTemplate, normalizeOnboardingTemplate } from "@/data/onboarding-template";

function dateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  const query = await searchParams;
  const initialStep =
    query.step === "goals"
      ? 2
      : query.step === "review"
        ? 3
        : query.step === "billing"
          ? 4
          : 0;

  const organizationId = session.user.organizationId;
  const [organization, clients, templateRow, services] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    }),
    prisma.client.findMany({
      where: view.clientView
        ? {
            organizationId,
            ...(session.user.role === "CLIENT"
              ? { userId: session.user.id }
              : { id: view.previewClientId || "" }),
          }
        : { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } },
      select: {
        id: true,
        firstName: true,
        optionalCoachingDataOptInAt: true,
        lastName: true,
        onboardingAgreement: { select: { id: true } },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.onboardingTemplate.findUnique({ where: { organizationId } }),
    prisma.service.findMany({
      where: { organizationId, active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        yearlyPriceCents: true,
        yearlyDiscountPercent: true,
        recurring: true,
      },
    }),
  ]);

  const template = templateRow
    ? normalizeOnboardingTemplate(templateRow.content)
    : defaultOnboardingTemplate;
  const stripeStatus = getStripeStatus();

  const sharedProps = {
    clients: clients.map((client) => ({
      id: client.id,
      name: `${client.firstName} ${client.lastName}`, optionalDataEnabled: Boolean(client.optionalCoachingDataOptInAt),
    })),
    today: dateKey(new Date(), organization.timezone),
    initialStep,
    template,
    services,
    stripeConfigured: stripeStatus.configured,
    allowPaymentSimulation: canSimulateStripePayment(stripeStatus.configured, !requiresAthleteInvite()),
    stripePublishableKey: stripeStatus.publishableKey,
    stripeMode: stripeStatus.mode,
  };

  if (view.clientView) {
    return (
      <div className="space-y-4">
        <header>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">
            Onboarding
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-[var(--c-ink)]">
            Coaching agreement &amp; goals
          </h1>
          <p className="mt-1 text-sm text-[var(--c-muted)]">
            Review your coaching agreement, set your goals
            {template.billing.enabled ? ", and complete your coaching plan setup." : "."}
          </p>
        </header>
        <OnboardingFlow {...sharedProps} lockedClient isAthlete={session.user.role === "CLIENT"} />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="CLIENT RECORDS"
        title="Client onboarding"
        description="Apply the shared expectations, maintain each athlete’s goals, and review onboarding billing."
      />
      <OnboardingFlow {...sharedProps} lockedClient={false} />
    </>
  );
}
