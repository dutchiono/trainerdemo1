import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generatePublicToken, getStripe } from "@/lib/stripe";

function mapStripeSubscriptionStatus(
  status: Stripe.Subscription.Status,
): "INCOMPLETE" | "ACTIVE" | "PAST_DUE" | "PAUSED" | "CANCELLED" {
  switch (status) {
    case "active":
    case "trialing":
      return "ACTIVE";
    case "past_due":
      return "PAST_DUE";
    case "paused":
      return "PAUSED";
    case "canceled":
    case "unpaid":
    case "incomplete_expired":
      return "CANCELLED";
    default:
      return "INCOMPLETE";
  }
}

function extractSubscriptionPeriodEnd(sub: Stripe.Subscription): Date | null {
  const itemPeriodEnd = sub.items?.data?.[0]?.current_period_end;
  if (typeof itemPeriodEnd === "number" && itemPeriodEnd > 0) {
    return new Date(itemPeriodEnd * 1000);
  }
  const topLevel = (sub as unknown as { current_period_end?: number }).current_period_end;
  if (typeof topLevel === "number" && topLevel > 0) {
    return new Date(topLevel * 1000);
  }
  return null;
}

function extractInvoiceSubscriptionId(stripeInvoice: Stripe.Invoice): string | null {
  const parentSub = stripeInvoice.parent?.subscription_details?.subscription;
  if (typeof parentSub === "string") return parentSub;
  if (parentSub && typeof parentSub === "object" && "id" in parentSub) return parentSub.id;
  const legacy = (stripeInvoice as unknown as { subscription?: string | { id: string } | null })
    .subscription;
  if (typeof legacy === "string") return legacy;
  if (legacy && typeof legacy === "object" && "id" in legacy) return legacy.id;
  return null;
}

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

  // 1. Checkout completed (one-time invoice OR new subscription)
  if (event.type === "checkout.session.completed") {
    const checkout = event.data.object;
    const organizationId = checkout.metadata?.organizationId;
    const customerId = typeof checkout.customer === "string" ? checkout.customer : null;

    if (checkout.mode === "payment") {
      const invoiceId = checkout.metadata?.invoiceId;
      if (invoiceId && organizationId && checkout.payment_status === "paid") {
        const invoice = await prisma.invoice.findFirst({
          where: { id: invoiceId, organizationId },
        });
        if (invoice) {
          // Idempotency guard: if this checkout session was already recorded as SUCCEEDED, skip
          const existingPayment = await prisma.payment.findUnique({
            where: { stripeCheckoutSessionId: checkout.id },
          });
          if (!existingPayment || existingPayment.status !== "SUCCEEDED") {
            const paidThisSession = checkout.amount_total ?? Math.max(0, invoice.totalCents - invoice.amountPaidCents);
            const paymentIntentId =
              typeof checkout.payment_intent === "string" ? checkout.payment_intent : null;
            const totalPaid = Math.min(
              invoice.totalCents,
              invoice.amountPaidCents + paidThisSession,
            );
            const isPaid = totalPaid >= invoice.totalCents;

            await prisma.$transaction([
              prisma.payment.upsert({
                where: { stripeCheckoutSessionId: checkout.id },
                create: {
                  organizationId,
                  invoiceId,
                  stripeCheckoutSessionId: checkout.id,
                  stripePaymentIntentId: paymentIntentId,
                  amountCents: paidThisSession,
                  currency: checkout.currency ?? invoice.currency,
                  method: "STRIPE",
                  status: "SUCCEEDED",
                  paidAt: new Date(),
                },
                update: {
                  stripePaymentIntentId: paymentIntentId,
                  amountCents: paidThisSession,
                  status: "SUCCEEDED",
                  paidAt: new Date(),
                },
              }),
              prisma.invoice.update({
                where: { id: invoiceId },
                data: {
                  amountPaidCents: totalPaid,
                  status: isPaid ? "PAID" : "PARTIAL",
                  paidAt: isPaid ? new Date() : invoice.paidAt,
                  ...(customerId ? { stripeCustomerId: customerId } : {}),
                },
              }),
              ...(customerId
                ? [
                    prisma.client.updateMany({
                      where: { id: invoice.clientId, stripeCustomerId: null },
                      data: { stripeCustomerId: customerId },
                    }),
                  ]
                : []),
              prisma.auditEvent.create({
                data: {
                  organizationId,
                  action: "payment.succeeded",
                  entityType: "Invoice",
                  entityId: invoiceId,
                  metadata: { checkoutSessionId: checkout.id, amountPaidCents: paidThisSession },
                },
              }),
            ]);
          }
        }
      }
    }

    if (checkout.mode === "subscription") {
      const subscriptionId = checkout.metadata?.subscriptionId;
      const stripeSubId =
        typeof checkout.subscription === "string" ? checkout.subscription : null;

      if (subscriptionId && organizationId && stripeSubId) {
        const subRecord = await prisma.subscription.findFirst({
          where: { id: subscriptionId, organizationId },
        });
        if (subRecord) {
          let currentPeriodEnd: Date | null = null;
          let mappedStatus: "INCOMPLETE" | "ACTIVE" | "PAST_DUE" | "PAUSED" | "CANCELLED" = "ACTIVE";
          try {
            const stripeSub = await getStripe().subscriptions.retrieve(stripeSubId);
            currentPeriodEnd = extractSubscriptionPeriodEnd(stripeSub);
            mappedStatus = mapStripeSubscriptionStatus(stripeSub.status);
          } catch {
            // Keep ACTIVE fallback if retrieve fails transiently
          }

          await prisma.$transaction([
            prisma.subscription.update({
              where: { id: subRecord.id },
              data: {
                stripeSubscriptionId: stripeSubId,
                stripeCustomerId: customerId || subRecord.stripeCustomerId,
                status: mappedStatus,
                currentPeriodEnd,
                cancelAtPeriodEnd: false,
              },
            }),
            ...(customerId
              ? [
                  prisma.client.updateMany({
                    where: { id: subRecord.clientId, stripeCustomerId: null },
                    data: { stripeCustomerId: customerId },
                  }),
                ]
              : []),
            prisma.auditEvent.create({
              data: {
                organizationId,
                action: "subscription.activated",
                entityType: "Subscription",
                entityId: subRecord.id,
                metadata: { stripeSubscriptionId: stripeSubId },
              },
            }),
          ]);
        }
      }
    }
  }

  // 2. Recurring subscription invoice paid (initial + every renewal!)
  if (event.type === "invoice.paid") {
    const stripeInvoice = event.data.object;
    const stripeSubId = extractInvoiceSubscriptionId(stripeInvoice);
    if (stripeSubId && stripeInvoice.amount_paid > 0) {
      const subRecord = await prisma.subscription.findUnique({
        where: { stripeSubscriptionId: stripeSubId },
      });
      if (subRecord) {
        // Idempotent check by Stripe invoice id
        const existingInvoice = await prisma.invoice.findUnique({
          where: { stripeInvoiceId: stripeInvoice.id },
        });

        const periodEndUnix = stripeInvoice.lines?.data?.[0]?.period?.end;
        const currentPeriodEnd =
          typeof periodEndUnix === "number" && periodEndUnix > 0
            ? new Date(periodEndUnix * 1000)
            : subRecord.currentPeriodEnd;

        if (!existingInvoice) {
          const paidAmount = stripeInvoice.amount_paid;
          const invoiceNumber =
            stripeInvoice.number || `SUB-${Date.now().toString().slice(-8)}`;
          const lineDesc = `${subRecord.planName} (${subRecord.interval === "year" ? "Yearly" : "Monthly"})`;

          await prisma.$transaction([
            prisma.invoice.create({
              data: {
                organizationId: subRecord.organizationId,
                clientId: subRecord.clientId,
                number: invoiceNumber,
                status: "PAID",
                currency: stripeInvoice.currency || subRecord.currency,
                subtotalCents: paidAmount,
                totalCents: paidAmount,
                amountPaidCents: paidAmount,
                paidAt: new Date(),
                stripeCustomerId:
                  typeof stripeInvoice.customer === "string"
                    ? stripeInvoice.customer
                    : subRecord.stripeCustomerId,
                stripeInvoiceId: stripeInvoice.id,
                publicToken: generatePublicToken(),
                lineItems: {
                  create: [
                    {
                      description: lineDesc,
                      quantity: 1,
                      unitPriceCents: paidAmount,
                      totalCents: paidAmount,
                      sortOrder: 0,
                    },
                  ],
                },
                payments: {
                  create: {
                    organizationId: subRecord.organizationId,
                    status: "SUCCEEDED",
                    method: "STRIPE",
                    amountCents: paidAmount,
                    currency: stripeInvoice.currency || subRecord.currency,
                    paidAt: new Date(),
                    note: `Stripe subscription ${stripeInvoice.billing_reason || "renewal"}`,
                  },
                },
              },
            }),
            prisma.subscription.update({
              where: { id: subRecord.id },
              data: {
                status: "ACTIVE",
                currentPeriodEnd,
              },
            }),
            prisma.auditEvent.create({
              data: {
                organizationId: subRecord.organizationId,
                action: "subscription.invoice_paid",
                entityType: "Subscription",
                entityId: subRecord.id,
                metadata: { stripeInvoiceId: stripeInvoice.id, amountPaidCents: paidAmount },
              },
            }),
          ]);
        } else {
          await prisma.subscription.update({
            where: { id: subRecord.id },
            data: { status: "ACTIVE", currentPeriodEnd },
          });
        }
      }
    }
  }

  // 3. Recurring subscription invoice payment failed
  if (event.type === "invoice.payment_failed") {
    const stripeInvoice = event.data.object;
    const stripeSubId = extractInvoiceSubscriptionId(stripeInvoice);
    if (stripeSubId) {
      const subRecord = await prisma.subscription.findUnique({
        where: { stripeSubscriptionId: stripeSubId },
      });
      if (subRecord) {
        await prisma.$transaction([
          prisma.subscription.update({
            where: { id: subRecord.id },
            data: { status: "PAST_DUE" },
          }),
          prisma.auditEvent.create({
            data: {
              organizationId: subRecord.organizationId,
              action: "subscription.payment_failed",
              entityType: "Subscription",
              entityId: subRecord.id,
              metadata: { stripeInvoiceId: stripeInvoice.id },
            },
          }),
        ]);
      }
    }
  }

  // 4. Subscription status / cancellation sync
  if (event.type === "customer.subscription.updated") {
    const stripeSub = event.data.object;
    const subRecord = await prisma.subscription.findUnique({
      where: { stripeSubscriptionId: stripeSub.id },
    });
    if (subRecord) {
      const nextStatus = mapStripeSubscriptionStatus(stripeSub.status);
      const currentPeriodEnd = extractSubscriptionPeriodEnd(stripeSub);
      await prisma.subscription.update({
        where: { id: subRecord.id },
        data: {
          status: nextStatus,
          currentPeriodEnd,
          cancelAtPeriodEnd: Boolean(stripeSub.cancel_at_period_end),
          canceledAt: stripeSub.canceled_at ? new Date(stripeSub.canceled_at * 1000) : null,
        },
      });
    }
  }

  if (event.type === "customer.subscription.deleted") {
    const stripeSub = event.data.object;
    const subRecord = await prisma.subscription.findUnique({
      where: { stripeSubscriptionId: stripeSub.id },
    });
    if (subRecord) {
      await prisma.$transaction([
        prisma.subscription.update({
          where: { id: subRecord.id },
          data: {
            status: "CANCELLED",
            cancelAtPeriodEnd: false,
            canceledAt: new Date(),
          },
        }),
        prisma.auditEvent.create({
          data: {
            organizationId: subRecord.organizationId,
            action: "subscription.deleted",
            entityType: "Subscription",
            entityId: subRecord.id,
          },
        }),
      ]);
    }
  }

  // 5. One-time PaymentIntent failure logging (creates or updates FAILED payment record)
  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object;
    const failureMessage = intent.last_payment_error?.message ?? "Payment failed";
    const updated = await prisma.payment.updateMany({
      where: { stripePaymentIntentId: intent.id },
      data: { status: "FAILED", failureMessage },
    });

    if (updated.count === 0 && intent.metadata?.invoiceId && intent.metadata?.organizationId) {
      const invoice = await prisma.invoice.findFirst({
        where: {
          id: intent.metadata.invoiceId,
          organizationId: intent.metadata.organizationId,
        },
      });
      if (invoice) {
        await prisma.$transaction([
          prisma.payment.upsert({
            where: { stripePaymentIntentId: intent.id },
            create: {
              organizationId: invoice.organizationId,
              invoiceId: invoice.id,
              stripePaymentIntentId: intent.id,
              amountCents: intent.amount,
              currency: intent.currency || invoice.currency,
              method: "STRIPE",
              status: "FAILED",
              failureMessage,
            },
            update: {
              status: "FAILED",
              failureMessage,
            },
          }),
          prisma.auditEvent.create({
            data: {
              organizationId: invoice.organizationId,
              action: "payment.failed",
              entityType: "Invoice",
              entityId: invoice.id,
              metadata: { paymentIntentId: intent.id, failureMessage },
            },
          }),
        ]);
      }
    }
  }

  // 6. Refund sync
  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const paymentIntentId =
      typeof charge.payment_intent === "string" ? charge.payment_intent : null;
    if (paymentIntentId) {
      const payment = await prisma.payment.findUnique({
        where: { stripePaymentIntentId: paymentIntentId },
        include: { invoice: true },
      });
      if (payment && payment.status !== "REFUNDED") {
        const refundedAmount = charge.amount_refunded ?? payment.amountCents;
        const isFullRefund = refundedAmount >= payment.amountCents;
        const newInvoicePaid = Math.max(0, payment.invoice.amountPaidCents - refundedAmount);

        await prisma.$transaction([
          prisma.payment.update({
            where: { id: payment.id },
            data: {
              stripeChargeId: charge.id,
              status: isFullRefund ? "REFUNDED" : payment.status,
              note: `Refunded ${refundedAmount} cents via Stripe`,
            },
          }),
          prisma.invoice.update({
            where: { id: payment.invoiceId },
            data: {
              amountPaidCents: newInvoicePaid,
              status:
                newInvoicePaid <= 0
                  ? "OPEN"
                  : newInvoicePaid < payment.invoice.totalCents
                    ? "PARTIAL"
                    : "PAID",
              paidAt: newInvoicePaid < payment.invoice.totalCents ? null : payment.invoice.paidAt,
            },
          }),
          prisma.auditEvent.create({
            data: {
              organizationId: payment.organizationId,
              action: "payment.refunded",
              entityType: "Invoice",
              entityId: payment.invoiceId,
              metadata: { chargeId: charge.id, refundedAmount },
            },
          }),
        ]);
      }
    }
  }

  return NextResponse.json({ received: true });
}
