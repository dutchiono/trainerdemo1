import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeStatus, stripeRequestOptions } from "@/lib/stripe";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const subscription = await prisma.subscription.findUnique({
    where: { publicToken: token },
    include: { organization: { select: { stripeAccountId: true } } },
  });

  if (!subscription || subscription.status === "CANCELLED") {
    return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
  }

  const sessionId = new URL(request.url).searchParams.get("session_id");
  let stripeSessionStatus: string | null = null;
  let stripePaymentStatus: string | null = null;

  const stripeStatus = getStripeStatus();
  if (
    sessionId &&
    stripeStatus.configured &&
    subscription.stripeCheckoutSessionId &&
    sessionId === subscription.stripeCheckoutSessionId
  ) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(
        sessionId,
        {},
        stripeRequestOptions(subscription.organization.stripeAccountId),
      );
      stripeSessionStatus = session.status;
      stripePaymentStatus = session.payment_status;
    } catch {
      // Ignore transient lookup issues
    }
  }

  return NextResponse.json(
    {
      status: subscription.status,
      amountCents: subscription.amountCents,
      interval: subscription.interval,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() || null,
      stripeSessionStatus,
      stripePaymentStatus,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
