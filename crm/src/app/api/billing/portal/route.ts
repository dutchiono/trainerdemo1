import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAppUrl, getStripe, getStripeStatus, stripeRequestOptions } from "@/lib/stripe";

const portalSchema = z.object({
  clientId: z.string().optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const stripeStatus = getStripeStatus();
  if (!stripeStatus.configured) {
    return NextResponse.json({ error: "Stripe is not configured yet" }, { status: 503 });
  }

  const appUrl = getAppUrl(request);
  if (!appUrl) {
    return NextResponse.json({ error: "APP_URL is not configured" }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = portalSchema.safeParse(body);
  const requestedClientId = parsed.success ? parsed.data.clientId : undefined;

  const client = await prisma.client.findFirst({
    where:
      session.user.role === "CLIENT"
        ? { userId: session.user.id, organizationId: session.user.organizationId }
        : { id: requestedClientId, organizationId: session.user.organizationId },
    include: {
      organization: true,
      subscriptions: {
        where: { stripeCustomerId: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Client profile not found" }, { status: 404 });
  }

  const stripeCustomerId = client.stripeCustomerId || client.subscriptions[0]?.stripeCustomerId;
  if (!stripeCustomerId) {
    return NextResponse.json(
      { error: "No Stripe billing account exists for this client yet" },
      { status: 400 },
    );
  }

  const returnPath = session.user.role === "CLIENT" ? "/profile" : "/billing";
  const portal = await getStripe().billingPortal.sessions.create(
    {
      customer: stripeCustomerId,
      return_url: `${appUrl}${returnPath}`,
    },
    stripeRequestOptions(client.organization.stripeAccountId),
  );

  return NextResponse.json({ url: portal.url });
}
