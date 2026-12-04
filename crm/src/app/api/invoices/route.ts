import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computeInvoiceTotals } from "@/lib/billing";
import { generatePublicToken } from "@/lib/stripe";

const lineItemSchema = z.object({
  serviceId: z.string().optional().nullable(),
  description: z.string().trim().min(1, "Item description is required").max(200),
  quantity: z.coerce.number().int().min(1).max(100),
  unitPriceCents: z.coerce.number().int().min(0).max(100_000_00),
});

const invoiceSchema = z.object({
  clientId: z.string().min(1, "Select a client"),
  dueAt: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  discountType: z.enum(["PERCENT", "FIXED"]).optional().nullable(),
  discountValue: z.coerce.number().int().min(0).optional().nullable(),
  discountLabel: z.string().trim().max(120).optional().nullable(),
  items: z.array(lineItemSchema).min(1, "Add at least one line item").max(30),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = invoiceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invoice details" },
      { status: 400 },
    );
  }

  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({
    where: { id: parsed.data.clientId, organizationId },
    select: { id: true, stripeCustomerId: true },
  });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  // Validate referenced serviceIds belong to this organization (if provided)
  const serviceIds = [
    ...new Set(
      parsed.data.items
        .map((item) => item.serviceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (serviceIds.length > 0) {
    const services = await prisma.service.findMany({
      where: { id: { in: serviceIds }, organizationId },
      select: { id: true },
    });
    if (services.length !== serviceIds.length) {
      return NextResponse.json({ error: "One or more selected services were not found" }, { status: 400 });
    }
  }

  const lines = parsed.data.items.map((item, index) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    totalCents: item.unitPriceCents * item.quantity,
    sortOrder: index,
  }));

  const discountType =
    parsed.data.discountType && (parsed.data.discountValue ?? 0) > 0
      ? parsed.data.discountType
      : null;
  const discountValue =
    discountType === "PERCENT"
      ? Math.min(100, Math.max(0, parsed.data.discountValue ?? 0))
      : discountType === "FIXED"
        ? Math.max(0, parsed.data.discountValue ?? 0)
        : null;

  const { subtotalCents, discountCents, totalCents } = computeInvoiceTotals(lines, {
    type: discountType,
    value: discountValue,
    label: parsed.data.discountLabel,
  });

  if (totalCents < 50 && totalCents !== 0) {
    return NextResponse.json(
      { error: "Total must be $0.00 or at least $0.50 for Stripe checkout" },
      { status: 400 },
    );
  }

  const invoice = await prisma.invoice.create({
    data: {
      organizationId,
      clientId: client.id,
      stripeCustomerId: client.stripeCustomerId,
      number: `INV-${Date.now().toString().slice(-8)}`,
      status: totalCents === 0 ? "PAID" : "OPEN",
      paidAt: totalCents === 0 ? new Date() : null,
      subtotalCents,
      discountCents,
      discountType,
      discountValue,
      discountLabel: discountType ? parsed.data.discountLabel || null : null,
      totalCents,
      notes: parsed.data.notes || null,
      dueAt: parsed.data.dueAt ? new Date(`${parsed.data.dueAt}T23:59:59`) : null,
      publicToken: generatePublicToken(),
      lineItems: { create: lines },
    },
    include: { lineItems: true },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "invoice.created",
      entityType: "Invoice",
      entityId: invoice.id,
      metadata: { subtotalCents, discountCents, totalCents },
    },
  });

  return NextResponse.json({ invoice }, { status: 201 });
}
