import Stripe from "stripe";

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
