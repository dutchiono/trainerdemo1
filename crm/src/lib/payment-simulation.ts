export function canSimulateStripePayment(stripeConfigured: boolean, publicEnrollment = false) {
  return !publicEnrollment && !stripeConfigured;
}

export function simulatedSubscriptionPeriodEnd(
  interval: string,
  now = new Date(),
) {
  const days = interval === "year" ? 365 : 30;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
