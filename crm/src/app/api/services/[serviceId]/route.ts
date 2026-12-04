import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computeYearlyPricing } from "@/lib/billing";

const updateServiceSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(400).optional().nullable(),
  priceCents: z.coerce.number().int().min(50).max(100_000_00).optional(),
  recurring: z.boolean().optional(),
  yearlyPriceCents: z.coerce.number().int().min(50).max(100_000_00).optional().nullable(),
  yearlyDiscountPercent: z.coerce.number().int().min(0).max(95).optional().nullable(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ serviceId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { serviceId } = await context.params;
  const existing = await prisma.service.findFirst({
    where: { id: serviceId, organizationId: session.user.organizationId },
  });
  if (!existing) return NextResponse.json({ error: "Service not found" }, { status: 404 });

  const parsed = updateServiceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid service update" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const nextRecurring = data.recurring ?? existing.recurring;
  const nextPriceCents = data.priceCents ?? existing.priceCents;

  let yearlyPriceCents: number | null = null;
  let yearlyDiscountPercent: number | null = null;

  if (nextRecurring) {
    const computed = computeYearlyPricing(
      nextPriceCents,
      data.yearlyPriceCents !== undefined ? data.yearlyPriceCents : existing.yearlyPriceCents,
      data.yearlyDiscountPercent !== undefined
        ? data.yearlyDiscountPercent
        : existing.yearlyDiscountPercent,
    );
    yearlyPriceCents = computed.yearlyCents;
    yearlyDiscountPercent = computed.discountPercent;
  }

  const service = await prisma.service.update({
    where: { id: existing.id },
    data: {
      name: data.name ?? existing.name,
      description: data.description !== undefined ? data.description || null : existing.description,
      priceCents: nextPriceCents,
      recurring: nextRecurring,
      billingInterval: nextRecurring ? "month" : "one_time",
      yearlyPriceCents,
      yearlyDiscountPercent,
      active: data.active ?? existing.active,
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: "service.updated",
      entityType: "Service",
      entityId: service.id,
      metadata: {
        name: service.name,
        priceCents: service.priceCents,
        recurring: service.recurring,
        yearlyPriceCents: service.yearlyPriceCents,
        active: service.active,
      },
    },
  });

  return NextResponse.json({ service });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ serviceId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { serviceId } = await context.params;
  const existing = await prisma.service.findFirst({
    where: { id: serviceId, organizationId: session.user.organizationId },
  });
  if (!existing) return NextResponse.json({ error: "Service not found" }, { status: 404 });

  await prisma.service.delete({ where: { id: existing.id } });

  await prisma.auditEvent.create({
    data: {
      organizationId: session.user.organizationId,
      actorId: session.user.id,
      action: "service.deleted",
      entityType: "Service",
      entityId: existing.id,
      metadata: { name: existing.name },
    },
  });

  return NextResponse.json({ deleted: true });
}
