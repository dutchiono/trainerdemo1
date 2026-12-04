import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStripe, getStripeStatus, stripeRequestOptions } from "@/lib/stripe";

const patchSubscriptionSchema = z.object({
  action: z.enum(["cancel_at_period_end", "cancel_now", "resume"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { subscriptionId } = await context.params;
  const organizationId = session.user.organizationId;

  const subscription = await prisma.subscription.findFirst({
    where: { id: subscriptionId, organizationId },
    include: { organization: true },
  });
  if (!subscription) return NextResponse.json({ error: "Subscription not found" }, { status: 404 });

  const parsed = patchSubscriptionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subscription action" }, { status: 400 });
  }

  const { action } = parsed.data;
  const stripeStatus = getStripeStatus();
  const options = stripeRequestOptions(subscription.organization.stripeAccountId);

  if (subscription.stripeSubscriptionId && stripeStatus.configured) {
    const stripe = getStripe();
    if (action === "cancel_at_period_end") {
      await stripe.subscriptions.update(
        subscription.stripeSubscriptionId,
        { cancel_at_period_end: true },
        options,
      );
      const updated = await prisma.subscription.update({
        where: { id: subscription.id },
        data: { cancelAtPeriodEnd: true },
      });
      await prisma.auditEvent.create({
        data: {
          organizationId,
          actorId: session.user.id,
          action: "subscription.cancel_scheduled",
          entityType: "Subscription",
          entityId: subscription.id,
        },
      });
      return NextResponse.json({ subscription: updated });
    }

    if (action === "resume") {
      await stripe.subscriptions.update(
        subscription.stripeSubscriptionId,
        { cancel_at_period_end: false },
        options,
      );
      const updated = await prisma.subscription.update({
        where: { id: subscription.id },
        data: { cancelAtPeriodEnd: false },
      });
      await prisma.auditEvent.create({
        data: {
          organizationId,
          actorId: session.user.id,
          action: "subscription.resumed",
          entityType: "Subscription",
          entityId: subscription.id,
        },
      });
      return NextResponse.json({ subscription: updated });
    }

    // cancel_now
    await stripe.subscriptions.cancel(subscription.stripeSubscriptionId, undefined, options);
  }

  const updated = await prisma.subscription.update({
    where: { id: subscription.id },
    data: {
      status: "CANCELLED",
      cancelAtPeriodEnd: false,
      canceledAt: new Date(),
    },
  });

  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "subscription.cancelled",
      entityType: "Subscription",
      entityId: subscription.id,
    },
  });

  return NextResponse.json({ subscription: updated });
}
