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

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const stripeStatus = getStripeStatus();
  if (!stripeStatus.configured) {
    return NextResponse.json({ error: "Stripe is not connected yet" }, { status: 503 });
  }

  const { token } = await context.params;
  const subscription = await prisma.subscription.findUnique({
    where: { publicToken: token },
    include: {
      client: true,
      organization: true,
      service: true,
    },
  });

  if (!subscription) {
    return NextResponse.json({ error: "Subscription offer not found" }, { status: 404 });
  }
  if (subscription.status === "ACTIVE") {
    return NextResponse.json({ error: "Subscription is already active" }, { status: 409 });
  }
  if (subscription.status === "CANCELLED") {
    return NextResponse.json({ error: "Subscription offer was cancelled" }, { status: 409 });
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
  const options = stripeRequestOptions(subscription.organization.stripeAccountId);
  const stripeCustomerId = await getOrCreateStripeCustomer({
    client: subscription.client,
    organization: subscription.organization,
  });

  const interval: "month" | "year" = subscription.interval === "year" ? "year" : "month";
  const descriptionParts = [
    subscription.service?.description || null,
    subscription.discountLabel || null,
  ].filter(Boolean);

  const metadata = {
    subscriptionId: subscription.id,
    organizationId: subscription.organizationId,
    clientId: subscription.clientId,
  };

  const baseParams: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    customer: stripeCustomerId,
    client_reference_id: subscription.id,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: subscription.currency,
          unit_amount: subscription.amountCents,
          recurring: { interval },
          product_data: {
            name: subscription.planName,
            description: descriptionParts.join(" · ").slice(0, 480) || undefined,
          },
        },
      },
    ],
    metadata,
    subscription_data: { metadata },
  };

  const sessionParams: Stripe.Checkout.SessionCreateParams =
    uiMode === "embedded"
      ? {
          ...baseParams,
          ui_mode: "embedded",
          return_url: `${appUrl}/pay/sub/${token}?session_id={CHECKOUT_SESSION_ID}`,
        }
      : {
          ...baseParams,
          success_url: `${appUrl}/pay/sub/${token}?session_id={CHECKOUT_SESSION_ID}&payment=success`,
          cancel_url: `${appUrl}/pay/sub/${token}?payment=cancelled`,
        };

  const checkout = await stripe.checkout.sessions.create(sessionParams, options);

  await prisma.subscription.update({
    where: { id: subscription.id },
    data: {
      stripeCustomerId,
      stripeCheckoutSessionId: checkout.id,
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
