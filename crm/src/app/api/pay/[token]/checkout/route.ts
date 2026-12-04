import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getAppUrl,
  getOrCreateStripeCustomer,
  getStripe,
  getStripeStatus,
  stripeRequestOptions,
} from "@/lib/stripe";
import { formatCurrency } from "@/lib/billing";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const stripeStatus = getStripeStatus();
  if (!stripeStatus.configured) {
    return NextResponse.json({ error: "Stripe is not connected yet" }, { status: 503 });
  }

  const { token } = await context.params;
  const invoice = await prisma.invoice.findUnique({
    where: { publicToken: token },
    include: {
      client: true,
      organization: true,
      lineItems: { orderBy: { sortOrder: "asc" } },
    },
  });

  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  if (["PAID", "VOID"].includes(invoice.status)) {
    return NextResponse.json({ error: `Invoice is ${invoice.status.toLowerCase()}` }, { status: 409 });
  }

  const remainingBalanceCents = Math.max(0, invoice.totalCents - invoice.amountPaidCents);
  if (remainingBalanceCents < 50) {
    return NextResponse.json(
      { error: "Invoice balance is already paid or below Stripe minimum ($0.50)" },
      { status: 409 },
    );
  }

  const appUrl = getAppUrl(request);
  if (!appUrl) {
    return NextResponse.json({ error: "APP_URL is not configured" }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const requestedMode = body?.uiMode === "hosted" ? "hosted" : "embedded";
  const uiMode: "embedded" | "hosted" =
    requestedMode === "embedded" && stripeStatus.embeddedReady ? "embedded" : "hosted";

  const stripe = getStripe();
  const options = stripeRequestOptions(invoice.organization.stripeAccountId);

  // Build exact Stripe line items that strictly match remainingBalanceCents
  let lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];
  const isUnmodifiedFullInvoice =
    invoice.amountPaidCents === 0 &&
    invoice.discountCents === 0 &&
    invoice.lineItems.length > 0 &&
    invoice.lineItems.reduce((sum, l) => sum + l.totalCents, 0) === remainingBalanceCents;

  if (isUnmodifiedFullInvoice) {
    lineItems = invoice.lineItems.map((line) => ({
      quantity: line.quantity,
      price_data: {
        currency: invoice.currency,
        unit_amount: line.unitPriceCents,
        product_data: { name: line.description },
      },
    }));
  } else {
    const summaryParts = invoice.lineItems.map((l) => `${l.quantity}× ${l.description}`);
    if (invoice.discountCents > 0) {
      summaryParts.push(
        `Discount: -${formatCurrency(invoice.discountCents, invoice.currency)}${invoice.discountLabel ? ` (${invoice.discountLabel})` : ""}`,
      );
    }
    if (invoice.amountPaidCents > 0) {
      summaryParts.push(
        `Prior payments: -${formatCurrency(invoice.amountPaidCents, invoice.currency)}`,
      );
    }
    lineItems = [
      {
        quantity: 1,
        price_data: {
          currency: invoice.currency,
          unit_amount: remainingBalanceCents,
          product_data: {
            name:
              invoice.amountPaidCents > 0
                ? `Invoice ${invoice.number} — Remaining balance`
                : `Invoice ${invoice.number}`,
            description: summaryParts.join(" · ").slice(0, 480) || undefined,
          },
        },
      },
    ];
  }

  const stripeCustomerId = await getOrCreateStripeCustomer({
    client: invoice.client,
    organization: invoice.organization,
  });

  const metadata = {
    invoiceId: invoice.id,
    organizationId: invoice.organizationId,
    clientId: invoice.clientId,
  };

  const baseParams: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    customer: stripeCustomerId,
    client_reference_id: invoice.id,
    line_items: lineItems,
    metadata,
    payment_intent_data: { metadata },
  };

  const sessionParams: Stripe.Checkout.SessionCreateParams =
    uiMode === "embedded"
      ? {
          ...baseParams,
          ui_mode: "embedded",
          return_url: `${appUrl}/pay/${token}?session_id={CHECKOUT_SESSION_ID}`,
        }
      : {
          ...baseParams,
          success_url: `${appUrl}/pay/${token}?session_id={CHECKOUT_SESSION_ID}&payment=success`,
          cancel_url: `${appUrl}/pay/${token}?payment=cancelled`,
        };

  const checkout = await stripe.checkout.sessions.create(sessionParams, options);

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      stripeCustomerId,
      stripeCheckoutSessionId: checkout.id,
      status: invoice.amountPaidCents > 0 ? "PARTIAL" : "OPEN",
    },
  });

  if (uiMode === "embedded") {
    return NextResponse.json({
      uiMode: "embedded",
      clientSecret: checkout.client_secret,
      sessionId: checkout.id,
    });
  }

  return NextResponse.json({
    uiMode: "hosted",
    checkoutUrl: checkout.url,
    sessionId: checkout.id,
  });
}
