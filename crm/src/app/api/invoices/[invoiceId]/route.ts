import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const patchInvoiceSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("record_payment"),
    amountCents: z.coerce.number().int().min(1, "Amount must be greater than $0.00"),
    method: z.enum(["ZELLE", "VENMO", "CASH", "CHECK", "OTHER"]).default("ZELLE"),
    note: z.string().trim().max(240).optional().nullable(),
  }),
  z.object({
    action: z.literal("void"),
  }),
  z.object({
    action: z.literal("reopen"),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ invoiceId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { invoiceId } = await context.params;
  const organizationId = session.user.organizationId;

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId },
  });
  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

  const parsed = patchInvoiceSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invoice action" },
      { status: 400 },
    );
  }

  if (parsed.data.action === "void") {
    if (invoice.status === "PAID") {
      return NextResponse.json({ error: "Cannot void a fully paid invoice" }, { status: 409 });
    }
    const updated = await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "VOID" },
    });
    await prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: session.user.id,
        action: "invoice.voided",
        entityType: "Invoice",
        entityId: invoice.id,
      },
    });
    return NextResponse.json({ invoice: updated });
  }

  if (parsed.data.action === "reopen") {
    if (invoice.status !== "VOID") {
      return NextResponse.json({ error: "Only voided invoices can be reopened" }, { status: 409 });
    }
    const nextStatus = invoice.amountPaidCents > 0 ? "PARTIAL" : "OPEN";
    const updated = await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: nextStatus },
    });
    await prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: session.user.id,
        action: "invoice.reopened",
        entityType: "Invoice",
        entityId: invoice.id,
      },
    });
    return NextResponse.json({ invoice: updated });
  }

  // action === "record_payment"
  if (invoice.status === "VOID") {
    return NextResponse.json({ error: "Cannot record payment on a voided invoice" }, { status: 409 });
  }
  const balance = Math.max(0, invoice.totalCents - invoice.amountPaidCents);
  if (balance <= 0) {
    return NextResponse.json({ error: "Invoice is already paid in full" }, { status: 409 });
  }

  const appliedCents = Math.min(parsed.data.amountCents, balance);
  const newPaidCents = invoice.amountPaidCents + appliedCents;
  const isPaid = newPaidCents >= invoice.totalCents;

  const [, updated] = await prisma.$transaction([
    prisma.payment.create({
      data: {
        organizationId,
        invoiceId: invoice.id,
        status: "SUCCEEDED",
        method: parsed.data.method,
        amountCents: appliedCents,
        currency: invoice.currency,
        note: parsed.data.note || null,
        paidAt: new Date(),
      },
    }),
    prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        amountPaidCents: newPaidCents,
        status: isPaid ? "PAID" : "PARTIAL",
        paidAt: isPaid ? new Date() : invoice.paidAt,
      },
    }),
    prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: session.user.id,
        action: "payment.recorded_manual",
        entityType: "Invoice",
        entityId: invoice.id,
        metadata: {
          amountCents: appliedCents,
          method: parsed.data.method,
          note: parsed.data.note || null,
        },
      },
    }),
  ]);

  return NextResponse.json({ invoice: updated });
}
