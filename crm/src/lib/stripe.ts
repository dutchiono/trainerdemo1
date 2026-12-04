import crypto from "node:crypto";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";

let stripeClient: Stripe | undefined;

export function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is required");
  stripeClient ??= new Stripe(secretKey);
  return stripeClient;
}

export function stripeRequestOptions(stripeAccountId?: string | null) {
  return stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;
}

export function getStripeStatus() {
  const secretKey = process.env.STRIPE_SECRET_KEY || "";
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";
  const appUrl = process.env.APP_URL || "";

  const isPlaceholder = (val: string) =>
    !val || /replace|placeholder|your_|xxx/i.test(val);

  const secretReady = !isPlaceholder(secretKey);
  const publishableReady = !isPlaceholder(publishableKey);
  const webhookReady = !isPlaceholder(webhookSecret);
  const appUrlReady = !isPlaceholder(appUrl) && /^https?:\/\//i.test(appUrl);

  const mode: "live" | "test" | "none" = !secretReady
    ? "none"
    : secretKey.startsWith("sk_live_")
      ? "live"
      : "test";

  return {
    configured: secretReady,
    mode,
    embeddedReady: secretReady && publishableReady,
    publishableKey: publishableReady ? publishableKey : null,
    webhookConfigured: webhookReady,
    appUrlConfigured: appUrlReady,
  };
}

export function getAppUrl(request?: Request): string | null {
  const envUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  if (request) {
    const url = new URL(request.url);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      return url.origin;
    }
  }
  return null;
}

export function generatePublicToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export async function getOrCreateStripeCustomer(params: {
  client: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    stripeCustomerId: string | null;
  };
  organization: {
    id: string;
    stripeAccountId: string | null;
  };
}): Promise<string> {
  if (params.client.stripeCustomerId) {
    return params.client.stripeCustomerId;
  }

  const stripe = getStripe();
  const options = stripeRequestOptions(params.organization.stripeAccountId);
  const customer = await stripe.customers.create(
    {
      name: `${params.client.firstName} ${params.client.lastName}`.trim(),
      email: params.client.email || undefined,
      metadata: {
        clientId: params.client.id,
        organizationId: params.organization.id,
      },
    },
    options,
  );

  await prisma.client.update({
    where: { id: params.client.id },
    data: { stripeCustomerId: customer.id },
  });

  return customer.id;
}
