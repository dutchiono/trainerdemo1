import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computeYearlyPricing } from "@/lib/billing";

const serviceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().trim().max(400).optional().nullable(),
  priceCents: z.coerce.number().int().min(50, "Price must be at least $0.50").max(100_000_00),
  recurring: z.boolean().default(false),
  yearlyPriceCents: z.coerce.number().int().min(50).max(100_000_00).optional().nullable(),
  yearlyDiscountPercent: z.coerce.number().int().min(0).max(95).optional().nullable(),
  active: z.boolean().optional().default(true),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const services = await prisma.service.findMany({
    where: { organizationId: session.user.organizationId },
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  return NextResponse.json({ services });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = serviceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid service details" },
      { status: 400 },
    );
  }

  const { name, description, priceCents, recurring, yearlyPriceCents, yearlyDiscountPercent, active } =
    parsed.data;

  let resolvedYearlyPriceCents: number | null = null;
  let resolvedYearlyDiscountPercent: number | null = null;

  if (recurring) {
    const computed = computeYearlyPricing(priceCents, yearlyPriceCents, yearlyDiscountPercent);
    resolvedYearlyPriceCents = computed.yearlyCents;
    resolvedYearlyDiscountPercent = computed.discountPercent;
  }

  const organizationId = session.user.organizationId;
  const count = await prisma.service.count({ where: { organizationId } });

  const service = await prisma.service.create({
    data: {
      organizationId,
      name,
      description: description || null,
      priceCents,
      recurring,
      billingInterval: recurring ? "month" : "one_time",
      yearlyPriceCents: resolvedYearlyPriceCents,
      yearlyDiscountPercent: resolvedYearlyDiscountPercent,
      active,
      sortOrder: count,
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "service.created",
      entityType: "Service",
      entityId: service.id,
      metadata: {
        name: service.name,
        priceCents: service.priceCents,
        recurring: service.recurring,
        yearlyPriceCents: service.yearlyPriceCents,
      },
    },
  });

  return NextResponse.json({ service }, { status: 201 });
}
