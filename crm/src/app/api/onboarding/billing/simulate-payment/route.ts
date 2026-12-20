import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
import { canSimulateStripePayment, simulatedSubscriptionPeriodEnd } from "@/lib/payment-simulation";
import { prisma } from "@/lib/prisma";
import { generatePublicToken, getStripeStatus } from "@/lib/stripe";

const simulationSchema = z.object({
  clientId: z.string().min(1),
  kind: z.enum(["invoice", "subscription"]),
  targetId: z.string().min(1),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!canSimulateStripePayment(getStripeStatus().configured, !requiresAthleteInvite())) {
    return NextResponse.json(
      { error: "Payment simulation is not available" },
      { status: 409 },
    );
  }

  const parsed = simulationSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment simulation target" }, { status: 400 });
  }

  const { clientId, kind, targetId } = parsed.data;
  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({
    where:
      session.user.role === "CLIENT"
        ? { id: clientId, organizationId, userId: session.user.id }
        : { id: clientId, organizationId },
    select: { id: true },
  });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  if (kind === "invoice") {
    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: targetId, clientId, organizationId },
      });
      if (!invoice || invoice.status === "VOID") return null;
      if (invoice.status === "PAID") return { status: "PAID", alreadyCompleted: true };

      const amountCents = Math.max(0, invoice.totalCents - invoice.amountPaidCents);
      const paidAt = new Date();
      const claimed = await tx.invoice.updateMany({
        where: {
          id: invoice.id,
          amountPaidCents: invoice.amountPaidCents,
          status: { notIn: ["PAID", "VOID"] },
        },
        data: { amountPaidCents: invoice.totalCents, status: "PAID", paidAt },
      });
      if (claimed.count === 0) return { status: "PAID", alreadyCompleted: true };

      if (amountCents > 0) {
        await tx.payment.create({
          data: {
            organizationId,
            invoiceId: invoice.id,
            status: "SUCCEEDED",
            method: "SIMULATED_STRIPE",
            amountCents,
            currency: invoice.currency,
            note: "Testing-only successful Stripe payment simulation",
            paidAt,
          },
        });
      }
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: session.user.id,
          action: "payment.succeeded_simulated",
          entityType: "Invoice",
          entityId: invoice.id,
          metadata: { amountPaidCents: amountCents, source: "onboarding_test_checkbox" },
        },
      });
      return { status: "PAID", alreadyCompleted: false };
    });

    if (!result) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    return NextResponse.json(result);
  }

  const result = await prisma.$transaction(async (tx) => {
    const subscription = await tx.subscription.findFirst({
      where: { id: targetId, clientId, organizationId },
    });
    if (!subscription || subscription.status === "CANCELLED") return null;
    if (subscription.status === "ACTIVE") {
      return { status: "ACTIVE", alreadyCompleted: true };
    }

    const currentPeriodEnd = simulatedSubscriptionPeriodEnd(subscription.interval);
    const claimed = await tx.subscription.updateMany({
      where: { id: subscription.id, status: "INCOMPLETE" },
      data: { status: "ACTIVE", currentPeriodEnd, cancelAtPeriodEnd: false },
    });
    if (claimed.count === 0) return { status: "ACTIVE", alreadyCompleted: true };

    const paidAt = new Date();
    const invoice = await tx.invoice.create({
      data: {
        organizationId,
        clientId,
        number: `SIM-${subscription.id.slice(-8).toUpperCase()}-${Date.now().toString().slice(-8)}`,
        status: "PAID",
        currency: subscription.currency,
        subtotalCents: subscription.amountCents,
        totalCents: subscription.amountCents,
        amountPaidCents: subscription.amountCents,
        paidAt,
        publicToken: generatePublicToken(),
        lineItems: {
          create: {
            description: `${subscription.planName} (${subscription.interval === "year" ? "Yearly" : "Monthly"})`,
            quantity: 1,
            unitPriceCents: subscription.amountCents,
            totalCents: subscription.amountCents,
            sortOrder: 0,
          },
        },
        payments: {
          create: {
            organizationId,
            status: "SUCCEEDED",
            method: "SIMULATED_STRIPE",
            amountCents: subscription.amountCents,
            currency: subscription.currency,
            note: "Testing-only successful Stripe subscription payment simulation",
            paidAt,
          },
        },
      },
    });
    await tx.subscription.update({
      where: { id: subscription.id },
      data: { invoiceId: invoice.id },
    });
    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId: session.user.id,
        action: "subscription.activated_simulated",
        entityType: "Subscription",
        entityId: subscription.id,
        metadata: { invoiceId: invoice.id, source: "onboarding_test_checkbox" },
      },
    });
    return { status: "ACTIVE", alreadyCompleted: false };
  });

  if (!result) return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
  return NextResponse.json(result);
}
