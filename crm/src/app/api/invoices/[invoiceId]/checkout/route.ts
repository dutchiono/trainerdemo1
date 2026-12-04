import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getAppUrl,
  getOrCreateStripeCustomer,
  getStripe,
  getStripeStatus,
  stripeRequestOptions,
} from "@/lib/stripe";

export async function POST(
  request: Request,
  context: { params: Promise<{ invoiceId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const stripeStatus = getStripeStatus();
  if (!stripeStatus.configured) {
    return NextResponse.json({ error: "Stripe is not connected yet" }, { status: 503 });
  }

  const { invoiceId } = await context.params;
  const invoice = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      organizationId: session.user.organizationId,
      ...(session.user.role === "CLIENT" ? { client: { userId: session.user.id } } : {}),
    },
    include: { client: true, lineItems: { orderBy: { sortOrder: "asc" } }, organization: true },
  });

  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  if (["PAID", "VOID"].includes(invoice.status)) {
    return NextResponse.json({ error: `Invoice is ${invoice.status.toLowerCase()}` }, { status: 409 });
  }

  const remainingBalanceCents = Math.max(0, invoice.totalCents - invoice.amountPaidCents);
  if (remainingBalanceCents < 50) {
    return NextResponse.json({ error: "No payable balance remaining" }, { status: 409 });
  }

  const appUrl = getAppUrl(request);
  if (!appUrl) return NextResponse.json({ error: "APP_URL is not configured" }, { status: 500 });

  const stripeCustomerId = await getOrCreateStripeCustomer({
    client: invoice.client,
    organization: invoice.organization,
  });

  const isExactFull =
    invoice.amountPaidCents === 0 &&
    invoice.discountCents === 0 &&
    invoice.lineItems.length > 0 &&
    invoice.lineItems.reduce((sum, l) => sum + l.totalCents, 0) === remainingBalanceCents;

  const lineItems = isExactFull
    ? invoice.lineItems.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: invoice.currency,
          unit_amount: item.unitPriceCents,
          product_data: { name: item.description },
        },
      }))
    : [
        {
          quantity: 1,
          price_data: {
            currency: invoice.currency,
            unit_amount: remainingBalanceCents,
            product_data: { name: `Invoice ${invoice.number}` },
          },
        },
      ];

  const metadata = {
    invoiceId: invoice.id,
    organizationId: invoice.organizationId,
    clientId: invoice.clientId,
  };
  const checkout = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      customer: stripeCustomerId,
      client_reference_id: invoice.id,
      line_items: lineItems,
      metadata,
      payment_intent_data: { metadata },
      success_url: `${appUrl}/billing?payment=success&invoice=${invoice.id}`,
      cancel_url: `${appUrl}/billing?payment=cancelled&invoice=${invoice.id}`,
    },
    stripeRequestOptions(invoice.organization.stripeAccountId),
  );

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      stripeCustomerId,
      stripeCheckoutSessionId: checkout.id,
      status: invoice.amountPaidCents > 0 ? "PARTIAL" : "OPEN",
    },
  });

  return NextResponse.json({ checkoutUrl: checkout.url });
}
