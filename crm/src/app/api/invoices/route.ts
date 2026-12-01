import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const invoiceSchema = z.object({
  clientId: z.string().min(1),
  dueAt: z.string().optional(),
  items: z.array(z.object({ serviceId: z.string().min(1), quantity: z.coerce.number().int().min(1).max(100) })).min(1).max(30),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = invoiceSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Select a client and at least one service" }, { status: 400 });
  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({ where: { id: parsed.data.clientId, organizationId }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  const serviceIds = [...new Set(parsed.data.items.map((item) => item.serviceId))];
  const services = await prisma.service.findMany({ where: { id: { in: serviceIds }, organizationId, active: true } });
  if (services.length !== serviceIds.length) return NextResponse.json({ error: "One or more services are unavailable" }, { status: 400 });
  const byId = new Map(services.map((service) => [service.id, service]));
  const lines = parsed.data.items.map((item, index) => { const service = byId.get(item.serviceId)!; return { description: service.name, quantity: item.quantity, unitPriceCents: service.priceCents, totalCents: service.priceCents * item.quantity, sortOrder: index }; });
  const subtotalCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
  const invoice = await prisma.invoice.create({ data: { organizationId, clientId: client.id, number: `INV-${Date.now().toString().slice(-8)}`, status: "OPEN", subtotalCents, totalCents: subtotalCents, dueAt: parsed.data.dueAt ? new Date(`${parsed.data.dueAt}T23:59:59`) : null, lineItems: { create: lines } }, include: { lineItems: true } });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: "invoice.created", entityType: "Invoice", entityId: invoice.id, metadata: { totalCents: invoice.totalCents } } });
  return NextResponse.json(invoice, { status: 201 });
}
