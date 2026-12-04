import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computeYearlyPricing } from "@/lib/billing";
import { generatePublicToken } from "@/lib/stripe";
import {
  normalizeOnboardingTemplate,
  resolveOnboardingProgramServices,
} from "@/data/onboarding-template";

const startSchema = z.object({
  clientId: z.string().min(1),
  serviceId: z.string().min(1),
  interval: z.enum(["month", "year"]).optional().default("month"),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = startSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Select a valid coaching plan" }, { status: 400 });
  }

  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({
    where:
      session.user.role === "CLIENT"
        ? { id: parsed.data.clientId, organizationId, userId: session.user.id }
        : { id: parsed.data.clientId, organizationId },
    include: {
      programAssignments: {
        where: { status: "ACTIVE" },
        orderBy: { startsOn: "desc" },
        take: 1,
        select: { programId: true },
      },
    },
  });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  // Server-side validation against OnboardingTemplate billing rules
  const templateRow = await prisma.onboardingTemplate.findUnique({ where: { organizationId } });
  const template = normalizeOnboardingTemplate(templateRow?.content);
  const programId = client.programAssignments[0]?.programId ?? null;
  const resolved = resolveOnboardingProgramServices(template.billing, programId);

  if (resolved.skip || template.billing.mode === "assigned_only") {
    return NextResponse.json(
      { error: "Self-serve plan selection is not enabled for this onboarding flow" },
      { status: 403 },
    );
  }
  if (resolved.serviceIds && !resolved.serviceIds.includes(parsed.data.serviceId)) {
    return NextResponse.json(
      { error: "Selected plan is not offered for this program" },
      { status: 403 },
    );
  }

  const service = await prisma.service.findFirst({
    where: { id: parsed.data.serviceId, organizationId, active: true },
  });
  if (!service) return NextResponse.json({ error: "Plan not found or inactive" }, { status: 404 });

  if (service.recurring) {
    const interval: "month" | "year" =
      parsed.data.interval === "year" && template.billing.allowYearlyToggle ? "year" : "month";
    const yearly = computeYearlyPricing(
      service.priceCents,
      service.yearlyPriceCents,
      service.yearlyDiscountPercent,
    );
    const amountCents = interval === "year" ? yearly.yearlyCents : service.priceCents;
    const baseAmountCents = interval === "year" ? yearly.annualFullCents : service.priceCents;
    const discountPercent = interval === "year" && yearly.discountPercent > 0 ? yearly.discountPercent : null;
    const discountLabel =
      discountPercent != null ? `Annual savings (${discountPercent}% off)` : null;

    // Reuse an existing pending subscription for the same client/service/interval/price
    const existing = await prisma.subscription.findFirst({
      where: {
        organizationId,
        clientId: client.id,
        serviceId: service.id,
        interval,
        amountCents,
        status: "INCOMPLETE",
        publicToken: { not: null },
      },
      orderBy: { createdAt: "desc" },
    });

    const sub =
      existing ||
      (await prisma.subscription.create({
        data: {
          organizationId,
          clientId: client.id,
          serviceId: service.id,
          planName: service.name,
          status: "INCOMPLETE",
          interval,
          amountCents,
          baseAmountCents,
          discountPercent,
          discountLabel,
          stripeCustomerId: client.stripeCustomerId,
          publicToken: generatePublicToken(),
        },
      }));

    if (!existing) {
      await prisma.auditEvent.create({
        data: {
          organizationId,
          actorId: session.user.id,
          action: "onboarding.subscription_selected",
          entityType: "Subscription",
          entityId: sub.id,
          metadata: { serviceId: service.id, interval, amountCents },
        },
      });
    }

    return NextResponse.json({
      kind: "subscription",
      id: sub.id,
      publicToken: sub.publicToken!,
      planName: sub.planName,
      interval: sub.interval,
      amountCents: sub.amountCents,
      checkoutEndpoint: `/api/pay/sub/${sub.publicToken}/checkout`,
      statusEndpoint: `/api/pay/sub/${sub.publicToken}/status`,
    });
  }

  // One-time service -> create or reuse OPEN invoice
  const existingInv = await prisma.invoice.findFirst({
    where: {
      organizationId,
      clientId: client.id,
      status: "OPEN",
      totalCents: service.priceCents,
      lineItems: { some: { description: service.name, unitPriceCents: service.priceCents } },
    },
    orderBy: { createdAt: "desc" },
  });

  const invoice =
    existingInv ||
    (await prisma.invoice.create({
      data: {
        organizationId,
        clientId: client.id,
        stripeCustomerId: client.stripeCustomerId,
        number: `INV-${Date.now().toString().slice(-8)}`,
        status: "OPEN",
        subtotalCents: service.priceCents,
        totalCents: service.priceCents,
        publicToken: generatePublicToken(),
        lineItems: {
          create: [
            {
              description: service.name,
              quantity: 1,
              unitPriceCents: service.priceCents,
              totalCents: service.priceCents,
              sortOrder: 0,
            },
          ],
        },
      },
    }));

  if (!existingInv) {
    await prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: session.user.id,
        action: "onboarding.invoice_selected",
        entityType: "Invoice",
        entityId: invoice.id,
        metadata: { serviceId: service.id, totalCents: invoice.totalCents },
      },
    });
  }

  return NextResponse.json({
    kind: "invoice",
    id: invoice.id,
    publicToken: invoice.publicToken,
    planName: service.name,
    amountCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents),
    checkoutEndpoint: `/api/pay/${invoice.publicToken}/checkout`,
    statusEndpoint: `/api/pay/${invoice.publicToken}/status`,
  });
}
