import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generatePublicToken } from "@/lib/stripe";

const createSubscriptionSchema = z.object({
  clientId: z.string().min(1, "Select a client"),
  serviceId: z.string().optional().nullable(),
  planName: z.string().trim().min(1, "Plan name is required").max(120),
  interval: z.enum(["month", "year"]),
  amountCents: z.coerce.number().int().min(50, "Plan price must be at least $0.50").max(100_000_00),
  baseAmountCents: z.coerce.number().int().min(0).max(100_000_00).optional(),
  discountPercent: z.coerce.number().int().min(0).max(95).optional().nullable(),
  discountLabel: z.string().trim().max(120).optional().nullable(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const subscriptions = await prisma.subscription.findMany({
    where: { organizationId: session.user.organizationId },
    include: {
      client: { select: { id: true, firstName: true, lastName: true, email: true } },
      service: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ subscriptions });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = createSubscriptionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subscription details" },
      { status: 400 },
    );
  }

  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({
    where: { id: parsed.data.clientId, organizationId },
    select: { id: true, stripeCustomerId: true },
  });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  if (parsed.data.serviceId) {
    const service = await prisma.service.findFirst({
      where: { id: parsed.data.serviceId, organizationId },
      select: { id: true },
    });
    if (!service) return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }

  const baseAmountCents = Math.max(parsed.data.amountCents, parsed.data.baseAmountCents ?? parsed.data.amountCents);
  const computedDiscountPct =
    parsed.data.discountPercent != null
      ? parsed.data.discountPercent
      : baseAmountCents > parsed.data.amountCents
        ? Math.round(((baseAmountCents - parsed.data.amountCents) / baseAmountCents) * 100)
        : null;

  const subscription = await prisma.subscription.create({
    data: {
      organizationId,
      clientId: client.id,
      serviceId: parsed.data.serviceId || null,
      planName: parsed.data.planName,
      status: "INCOMPLETE",
      interval: parsed.data.interval,
      amountCents: parsed.data.amountCents,
      baseAmountCents,
      discountPercent: computedDiscountPct && computedDiscountPct > 0 ? computedDiscountPct : null,
      discountLabel:
        computedDiscountPct && computedDiscountPct > 0
          ? parsed.data.discountLabel ||
            (parsed.data.interval === "year" ? `Annual savings (${computedDiscountPct}% off)` : `${computedDiscountPct}% off`)
          : null,
      stripeCustomerId: client.stripeCustomerId,
      publicToken: generatePublicToken(),
    },
    include: {
      client: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "subscription.created",
      entityType: "Subscription",
      entityId: subscription.id,
      metadata: {
        planName: subscription.planName,
        interval: subscription.interval,
        amountCents: subscription.amountCents,
      },
    },
  });

  return NextResponse.json({ subscription }, { status: 201 });
}
