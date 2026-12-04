import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeStatus, stripeRequestOptions } from "@/lib/stripe";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const invoice = await prisma.invoice.findUnique({
    where: { publicToken: token },
    include: { organization: { select: { stripeAccountId: true } } },
  });

  if (!invoice || invoice.status === "VOID") {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const sessionId = new URL(request.url).searchParams.get("session_id");
  let stripeSessionStatus: string | null = null;
  let stripePaymentStatus: string | null = null;

  const stripeStatus = getStripeStatus();
  if (
    sessionId &&
    stripeStatus.configured &&
    invoice.stripeCheckoutSessionId &&
    sessionId === invoice.stripeCheckoutSessionId
  ) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(
        sessionId,
        {},
        stripeRequestOptions(invoice.organization.stripeAccountId),
      );
      stripeSessionStatus = session.status;
      stripePaymentStatus = session.payment_status;
    } catch {
      // Ignore transient Stripe lookup failures; DB status remains authoritative
    }
  }

  return NextResponse.json(
    {
      status: invoice.status,
      totalCents: invoice.totalCents,
      amountPaidCents: invoice.amountPaidCents,
      balanceCents: Math.max(0, invoice.totalCents - invoice.amountPaidCents),
      stripeSessionStatus,
      stripePaymentStatus,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
