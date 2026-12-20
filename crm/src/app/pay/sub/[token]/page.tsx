import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getStripeStatus } from "@/lib/stripe";
import { formatCurrency } from "@/lib/billing";
import { BrandLogoMark } from "@/components/BrandLogo";
import { EmbeddedStripeCheckout } from "@/components/billing/EmbeddedStripeCheckout";

export const metadata: Metadata = {
  title: "Coaching Plan — DeLoCo Training",
  robots: { index: false, follow: false },
};

export default async function PaySubscriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ session_id?: string; payment?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const subscription = await prisma.subscription.findUnique({
    where: { publicToken: token },
    include: {
      client: { select: { firstName: true, lastName: true } },
      organization: { select: { name: true } },
      service: { select: { description: true } },
    },
  });

  if (!subscription || subscription.status === "CANCELLED") notFound();

  const stripeStatus = getStripeStatus();
  const isYearly = subscription.interval === "year";
  const intervalWord = isYearly ? "year" : "month";
  const savingsCents = Math.max(0, subscription.baseAmountCents - subscription.amountCents);
  const effectiveMonthlyCents = isYearly
    ? Math.round(subscription.amountCents / 12)
    : subscription.amountCents;

  return (
    <main className="grid min-h-screen place-items-center bg-field-forest px-4 py-10 text-field-mist">
      <section className="w-full max-w-2xl rounded-3xl border border-field-stone/25 bg-field-forest-raised p-6 shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <BrandLogoMark variant="on-dark" size={42} />
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-field-stone">
                DeLoCo Training · @delo_lifts
              </p>
              <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-field-mist">
                {subscription.planName}
              </h1>
              <p className="mt-1 text-sm text-field-stone">
                For {subscription.client.firstName} {subscription.client.lastName} ·{" "}
                {isYearly ? "Annual recurring plan" : "Monthly recurring plan"}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-field-stone/35 bg-field-forest px-3 py-1 text-xs font-bold uppercase tracking-wider text-field-mist">
            {isYearly ? "Yearly" : "Monthly"}
          </span>
        </div>

        {subscription.service?.description && (
          <p className="mt-4 text-sm text-field-mist/80">{subscription.service.description}</p>
        )}

        {/* Pricing summary */}
        <div className="my-6 rounded-2xl border border-field-stone/25 bg-field-forest/70 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-field-stone">
                Recurring rate
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <strong className="text-3xl font-bold text-field-mist">
                  {formatCurrency(subscription.amountCents, subscription.currency)}
                </strong>
                <span className="text-sm text-field-stone">/ {intervalWord}</span>
              </div>
              {isYearly && (
                <p className="mt-1 text-xs text-field-stone">
                  {formatCurrency(effectiveMonthlyCents, subscription.currency)}/mo billed annually
                </p>
              )}
            </div>

            {savingsCents > 0 && (
              <div className="rounded-xl border border-field-stone/35 bg-field-forest-raised px-3.5 py-2 text-right">
                <p className="text-xs font-bold text-field-mist">
                  {subscription.discountLabel ||
                    (subscription.discountPercent
                      ? `Save ${subscription.discountPercent}%`
                      : "Discount applied")}
                </p>
                <p className="text-xs text-field-stone">
                  Save {formatCurrency(savingsCents, subscription.currency)} per {intervalWord}
                </p>
              </div>
            )}
          </div>

          <p className="mt-4 border-t border-field-stone/20 pt-3 text-xs text-field-stone">
            Renews automatically every {intervalWord} via Stripe. Update your payment method or
            manage your plan anytime from your client profile.
          </p>
        </div>

        {subscription.status === "ACTIVE" ? (
          <div className="rounded-2xl border border-field-stone/35 bg-field-forest p-5 text-field-mist">
            <p className="text-base font-bold">Subscription active</p>
            <p className="mt-1 text-sm text-field-stone">
              Your {isYearly ? "annual" : "monthly"} coaching plan is active.
              {subscription.currentPeriodEnd
                ? ` Next renewal: ${new Date(subscription.currentPeriodEnd).toLocaleDateString(
                    "en-US",
                    { month: "short", day: "numeric", year: "numeric" },
                  )}.`
                : ""}
            </p>
          </div>
        ) : (
          <EmbeddedStripeCheckout
            checkoutEndpoint={`/api/pay/sub/${token}/checkout`}
            statusEndpoint={`/api/pay/sub/${token}/status`}
            ctaLabel={`Start ${isYearly ? "Yearly" : "Monthly"} Plan — ${formatCurrency(
              subscription.amountCents,
              subscription.currency,
            )}/${isYearly ? "yr" : "mo"}`}
            stripeConfigured={stripeStatus.configured}
            publishableKey={stripeStatus.publishableKey}
            sessionId={query.session_id}
            paymentState={query.payment}
            modeLabel={
              stripeStatus.mode === "test"
                ? "Stripe Test Mode"
                : stripeStatus.embeddedReady
                  ? "Embedded Checkout"
                  : undefined
            }
          />
        )}
      </section>
    </main>
  );
}
