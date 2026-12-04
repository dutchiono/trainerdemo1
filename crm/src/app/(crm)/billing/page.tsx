import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStripeStatus } from "@/lib/stripe";
import { BillingWorkspace } from "@/components/billing/BillingWorkspace";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");

  const query = await searchParams;
  const initialView =
    query.view === "collected" || query.view === "outstanding" ? query.view : null;
  const organizationId = session.user.organizationId;

  const [clients, services, allInvoices, allSubscriptions] = await Promise.all([
    prisma.client.findMany({
      where: { organizationId, status: { in: ["ACTIVE", "LEAD", "PAUSED"] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ status: "asc" }, { lastName: "asc" }],
    }),
    prisma.service.findMany({
      where: { organizationId },
      orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.invoice.findMany({
      where: { organizationId },
      include: {
        client: { select: { firstName: true, lastName: true } },
        lineItems: { orderBy: { sortOrder: "asc" } },
        payments: { where: { status: "SUCCEEDED" }, select: { method: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.subscription.findMany({
      where: { organizationId },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const stripeStatus = getStripeStatus();

  return (
    <BillingWorkspace
      initialView={initialView}
      clients={clients.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}` }))}
      services={services.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        priceCents: s.priceCents,
        yearlyPriceCents: s.yearlyPriceCents,
        yearlyDiscountPercent: s.yearlyDiscountPercent,
        recurring: s.recurring,
        active: s.active,
      }))}
      invoices={allInvoices.map((inv) => ({
        id: inv.id,
        number: inv.number,
        status: inv.status,
        currency: inv.currency,
        subtotalCents: inv.subtotalCents,
        discountCents: inv.discountCents,
        discountLabel: inv.discountLabel,
        totalCents: inv.totalCents,
        amountPaidCents: inv.amountPaidCents,
        dueAt: inv.dueAt?.toISOString() ?? null,
        paidAt: inv.paidAt?.toISOString() ?? null,
        createdAt: inv.createdAt.toISOString(),
        publicToken: inv.publicToken,
        clientName: `${inv.client.firstName} ${inv.client.lastName}`,
        lineSummary: inv.lineItems
          .map((l) => `${l.quantity}× ${l.description}`)
          .join(", "),
        paymentMethods: [...new Set(inv.payments.map((p) => p.method))],
      }))}
      subscriptions={allSubscriptions.map((sub) => ({
        id: sub.id,
        planName: sub.planName,
        status: sub.status,
        interval: sub.interval,
        amountCents: sub.amountCents,
        baseAmountCents: sub.baseAmountCents,
        discountPercent: sub.discountPercent,
        discountLabel: sub.discountLabel,
        currency: sub.currency,
        publicToken: sub.publicToken,
        currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        clientName: `${sub.client.firstName} ${sub.client.lastName}`,
        clientId: sub.client.id,
        hasStripeSubscription: Boolean(sub.stripeSubscriptionId),
      }))}
      stripeStatus={{
        configured: stripeStatus.configured,
        mode: stripeStatus.mode,
        embeddedReady: stripeStatus.embeddedReady,
        webhookConfigured: stripeStatus.webhookConfigured,
        appUrlConfigured: stripeStatus.appUrlConfigured,
      }}
    />
  );
}
