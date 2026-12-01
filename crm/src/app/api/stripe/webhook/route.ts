import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: "Stripe webhook is not configured" }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const checkout = event.data.object;
    const invoiceId = checkout.metadata?.invoiceId;
    const organizationId = checkout.metadata?.organizationId;

    if (invoiceId && organizationId && checkout.payment_status === "paid") {
      const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, organizationId } });
      if (invoice) {
        const amountPaidCents = checkout.amount_total ?? invoice.totalCents;
        const paymentIntentId =
          typeof checkout.payment_intent === "string" ? checkout.payment_intent : null;

        await prisma.$transaction([
          prisma.payment.upsert({
            where: { stripeCheckoutSessionId: checkout.id },
            create: {
              organizationId,
              invoiceId,
              stripeCheckoutSessionId: checkout.id,
              stripePaymentIntentId: paymentIntentId,
              amountCents: amountPaidCents,
              currency: checkout.currency ?? invoice.currency,
              status: "SUCCEEDED",
              paidAt: new Date(),
            },
            update: {
              stripePaymentIntentId: paymentIntentId,
              amountCents: amountPaidCents,
              status: "SUCCEEDED",
              paidAt: new Date(),
            },
          }),
          prisma.invoice.update({
            where: { id: invoiceId },
            data: {
              amountPaidCents,
              status: amountPaidCents >= invoice.totalCents ? "PAID" : "PARTIAL",
              paidAt: amountPaidCents >= invoice.totalCents ? new Date() : null,
            },
          }),
          prisma.auditEvent.create({
            data: {
              organizationId,
              action: "payment.succeeded",
              entityType: "Invoice",
              entityId: invoiceId,
              metadata: { checkoutSessionId: checkout.id, amountPaidCents },
            },
          }),
        ]);
      }
    }
  }

  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object;
    await prisma.payment.updateMany({
      where: { stripePaymentIntentId: intent.id },
      data: {
        status: "FAILED",
        failureMessage: intent.last_payment_error?.message ?? "Payment failed",
      },
    });
  }

  return NextResponse.json({ received: true });
}
