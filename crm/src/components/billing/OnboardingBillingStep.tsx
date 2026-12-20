"use client";

import { useMemo, useState } from "react";
import { computeYearlyPricing, formatCurrency } from "@/lib/billing";
import {
  resolveOnboardingProgramServices,
  type OnboardingBillingConfig,
} from "@/data/onboarding-template";
import { EmbeddedStripeCheckout } from "@/components/billing/EmbeddedStripeCheckout";

export type OnboardingServiceOption = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  yearlyPriceCents: number | null;
  yearlyDiscountPercent: number | null;
  recurring: boolean;
};

export type OnboardingBillingContext = {
  assignedProgram: { id: string; name: string } | null;
  activeSubscriptions: Array<{
    id: string;
    planName: string;
    interval: string;
    amountCents: number;
    currentPeriodEnd: string | null;
  }>;
  pendingSubscriptions: Array<{
    id: string;
    planName: string;
    interval: string;
    amountCents: number;
    baseAmountCents: number;
    discountPercent: number | null;
    discountLabel: string | null;
    publicToken: string;
  }>;
  openInvoices: Array<{
    id: string;
    number: string;
    totalCents: number;
    balanceCents: number;
    discountCents: number;
    discountLabel: string | null;
    publicToken: string;
    summary: string;
  }>;
};

type ActiveCheckoutTarget = {
  id: string;
  kind: "subscription" | "invoice";
  planName: string;
  amountCents: number;
  interval?: string;
  checkoutEndpoint: string;
  statusEndpoint: string;
};

export function OnboardingBillingStep({
  clientId,
  clientName,
  config,
  services,
  billingContext,
  stripeConfigured,
  allowPaymentSimulation = false,
  stripePublishableKey,
  stripeMode,
}: {
  clientId: string;
  clientName: string;
  config: OnboardingBillingConfig;
  services: OnboardingServiceOption[];
  billingContext: OnboardingBillingContext | null;
  stripeConfigured: boolean;
  allowPaymentSimulation?: boolean;
  stripePublishableKey: string | null;
  stripeMode: "live" | "test" | "none";
}) {
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [activeTarget, setActiveTarget] = useState<ActiveCheckoutTarget | null>(null);
  const [simulationState, setSimulationState] = useState<"idle" | "saving" | "complete">("idle");

  const resolved = useMemo(
    () => resolveOnboardingProgramServices(config, billingContext?.assignedProgram?.id),
    [config, billingContext?.assignedProgram?.id],
  );

  const offeredServices = useMemo(() => {
    if (resolved.skip) return [];
    if (!resolved.serviceIds) return services;
    const allowed = new Set(resolved.serviceIds);
    return services.filter((s) => allowed.has(s.id));
  }, [resolved, services]);

  const hasRecurringOption = offeredServices.some((s) => s.recurring);
  const maxYearlyDiscountPct = offeredServices.reduce((best, s) => {
    if (!s.recurring) return best;
    const y = computeYearlyPricing(s.priceCents, s.yearlyPriceCents, s.yearlyDiscountPercent);
    return Math.max(best, y.discountPercent);
  }, 0);

  const pendingSub = billingContext?.pendingSubscriptions[0] || null;
  const openInvoice = billingContext?.openInvoices[0] || null;
  const activeSub = billingContext?.activeSubscriptions[0] || null;

  const effectiveSelectedId =
    selectedServiceId && offeredServices.some((s) => s.id === selectedServiceId)
      ? selectedServiceId
      : offeredServices[0]?.id || "";

  async function startSelectedPlan() {
    if (!effectiveSelectedId) return;
    setError("");
    setStarting(true);
    try {
      const res = await fetch("/api/onboarding/billing/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId,
          serviceId: effectiveSelectedId,
          interval,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not prepare checkout");
        setStarting(false);
        return;
      }
      setActiveTarget({
        id: data.id,
        kind: data.kind,
        planName: data.planName,
        amountCents: data.amountCents,
        interval: data.interval,
        checkoutEndpoint: data.checkoutEndpoint,
        statusEndpoint: data.statusEndpoint,
      });
    } catch {
      setError("Network error preparing checkout. Please try again.");
    } finally {
      setStarting(false);
    }
  }

  async function simulateSuccessfulPayment(target: ActiveCheckoutTarget) {
    setError("");
    setSimulationState("saving");
    try {
      const response = await fetch("/api/onboarding/billing/simulate-payment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, kind: target.kind, targetId: target.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Could not simulate payment");
        setSimulationState("idle");
        return;
      }
      setSimulationState("complete");
    } catch {
      setError("Network error simulating payment. Please try again.");
      setSimulationState("idle");
    }
  }

  // Case 1: Already active subscription and no open invoices
  if (activeSub && !openInvoice && !pendingSub) {
    return (
      <div className="space-y-4">
        <header>
          <p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">
            Plan &amp; Billing
          </p>
          <h1 className="mt-2 text-3xl font-black md:text-4xl">Your plan is active.</h1>
        </header>
        <section className="rounded-2xl border border-field-stone bg-field-surface-muted p-6 text-field-forest">
          <p className="text-lg font-black">{activeSub.planName}</p>
          <p className="mt-1 text-sm">
            {formatCurrency(activeSub.amountCents)}/{activeSub.interval === "year" ? "year" : "month"}
            {activeSub.currentPeriodEnd
              ? ` · Next renewal ${new Date(activeSub.currentPeriodEnd).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}`
              : ""}
          </p>
          <p className="mt-2 text-xs text-field-forest">
            You&apos;re all set — you can manage your payment method anytime from your Profile page.
          </p>
        </section>
      </div>
    );
  }

  // Case 2: Pre-assigned pending subscription or open invoice (when mode !== "select_plan")
  const assignedCheckout: ActiveCheckoutTarget | null =
    config.mode !== "select_plan"
      ? pendingSub
        ? {
            id: pendingSub.id,
            kind: "subscription",
            planName: pendingSub.planName,
            amountCents: pendingSub.amountCents,
            interval: pendingSub.interval,
            checkoutEndpoint: `/api/pay/sub/${pendingSub.publicToken}/checkout`,
            statusEndpoint: `/api/pay/sub/${pendingSub.publicToken}/status`,
          }
        : openInvoice
          ? {
              id: openInvoice.id,
              kind: "invoice",
              planName: `${openInvoice.number} — ${openInvoice.summary}`,
              amountCents: openInvoice.balanceCents,
              checkoutEndpoint: `/api/pay/${openInvoice.publicToken}/checkout`,
              statusEndpoint: `/api/pay/${openInvoice.publicToken}/status`,
            }
          : null
      : null;

  const checkoutToShow = activeTarget || assignedCheckout;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">
          Plan &amp; Payment
        </p>
        <h1 className="mt-2 text-3xl font-black md:text-4xl">{config.heading}</h1>
        <p className="mt-2 max-w-3xl opacity-75">{config.description}</p>
        {billingContext?.assignedProgram && (
          <p className="mt-2 inline-block rounded-full bg-field-surface-muted px-3 py-1 text-xs font-bold text-field-forest">
            Program: {billingContext.assignedProgram.name}
          </p>
        )}
      </header>

      {checkoutToShow ? (
        <section className="rounded-3xl border border-white/10 bg-field-forest p-6 text-white shadow-xl">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-field-mist">
                {checkoutToShow.kind === "subscription" ? "Recurring Coaching Plan" : "Invoice"}
              </p>
              <h2 className="mt-1 text-2xl font-black">{checkoutToShow.planName}</h2>
              <p className="mt-0.5 text-sm text-white/65">For {clientName}</p>
            </div>
            <div className="text-right">
              <strong className="text-2xl font-black">
                {formatCurrency(checkoutToShow.amountCents)}
              </strong>
              {checkoutToShow.interval && (
                <span className="ml-1 text-sm text-white/65">
                  /{checkoutToShow.interval === "year" ? "yr" : "mo"}
                </span>
              )}
              {activeTarget && (
                <button
                  type="button"
                  onClick={() => setActiveTarget(null)}
                  className="mt-1 block text-xs text-field-mist underline"
                >
                  Change plan
                </button>
              )}
            </div>
          </div>

          <EmbeddedStripeCheckout
            checkoutEndpoint={checkoutToShow.checkoutEndpoint}
            statusEndpoint={checkoutToShow.statusEndpoint}
            ctaLabel={
              checkoutToShow.kind === "subscription"
                ? `Start plan — ${formatCurrency(checkoutToShow.amountCents)}/${
                    checkoutToShow.interval === "year" ? "yr" : "mo"
                  }`
                : `Pay ${formatCurrency(checkoutToShow.amountCents)} securely`
            }
            stripeConfigured={stripeConfigured}
            publishableKey={stripePublishableKey}
            modeLabel={
              stripeMode === "test"
                ? "Stripe Test Mode"
                : stripePublishableKey
                  ? "Embedded Checkout"
                  : undefined
            }
          />

          {allowPaymentSimulation && (!stripeConfigured) && (
            <label className="mt-5 flex cursor-pointer gap-3 rounded-2xl border border-amber-200/40 bg-amber-100/10 p-4 text-sm text-white">
              <input
                type="checkbox"
                checked={simulationState !== "idle"}
                disabled={simulationState !== "idle"}
                onChange={(event) => {
                  if (event.target.checked) void simulateSuccessfulPayment(checkoutToShow);
                }}
                className="mt-0.5 size-5 shrink-0 accent-amber-300"
              />
              <span>
                <strong className="block text-amber-100">
                  {simulationState === "complete"
                    ? "Successful Stripe payment simulated"
                    : simulationState === "saving"
                      ? "Simulating successful payment…"
                      : "Simulate successful Stripe payment"}
                </strong>
                <span className="mt-1 block text-white/65">
                  Testing only. This marks the invoice paid or the plan active so the rest of the
                  athlete onboarding flow can be tested.
                </span>
              </span>
            </label>
          )}
        </section>
      ) : config.mode === "assigned_only" ? (
        <section className="rounded-2xl border border-field-line bg-white p-6 text-field-forest">
          <h2 className="text-lg font-black">No invoice or plan assigned yet</h2>
          <p className="mt-1 text-sm text-field-muted">
            Your coach will send your customized billing plan once onboarding is reviewed. You can
            finish submitting your onboarding now.
          </p>
        </section>
      ) : offeredServices.length === 0 ? (
        <section className="rounded-2xl border border-field-line bg-white p-6 text-field-forest">
          <h2 className="text-lg font-black">No plans configured for this program</h2>
          <p className="mt-1 text-sm text-field-muted">
            Your coach hasn&apos;t attached selectable plans yet. You can complete onboarding now and
            handle billing directly with your coach.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {hasRecurringOption && config.allowYearlyToggle && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-field-line bg-white p-4">
              <span className="text-sm font-bold text-field-forest">Billing cycle</span>
              <div className="flex gap-1 rounded-xl bg-field-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setInterval("month")}
                  className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                    interval === "month"
                      ? "bg-field-forest text-white"
                      : "text-field-support-ink hover:text-field-forest"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setInterval("year")}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                    interval === "year"
                      ? "bg-field-forest text-white"
                      : "text-field-support-ink hover:text-field-forest"
                  }`}
                >
                  <span>Yearly</span>
                  {maxYearlyDiscountPct > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        interval === "year"
                          ? "bg-field-mist text-field-forest"
                          : "bg-field-surface-muted text-field-forest"
                      }`}
                    >
                      Save up to {maxYearlyDiscountPct}%
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {offeredServices.map((svc) => {
              const selected = effectiveSelectedId === svc.id;
              const yearly = svc.recurring
                ? computeYearlyPricing(
                    svc.priceCents,
                    svc.yearlyPriceCents,
                    svc.yearlyDiscountPercent,
                  )
                : null;
              const showYearly = svc.recurring && config.allowYearlyToggle && interval === "year" && yearly;
              const displayCents = showYearly ? yearly.yearlyCents : svc.priceCents;

              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => setSelectedServiceId(svc.id)}
                  className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition ${
                    selected
                      ? "border-field-forest bg-field-mist ring-2 ring-field-forest/30"
                      : "border-field-line bg-white hover:border-field-stone"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-field-surface-muted px-2.5 py-0.5 text-[11px] font-bold uppercase text-field-forest">
                        {svc.recurring ? (showYearly ? "Yearly Plan" : "Monthly Plan") : "One-time"}
                      </span>
                      {showYearly && yearly.discountPercent > 0 && (
                        <span className="rounded-full bg-field-forest px-2.5 py-0.5 text-[11px] font-black text-field-mist">
                          Save {yearly.discountPercent}%
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-lg font-black text-field-forest">{svc.name}</h3>
                    {svc.description && (
                      <p className="mt-1 text-sm text-field-muted">{svc.description}</p>
                    )}
                  </div>

                  <div className="mt-4 border-t border-field-line pt-3">
                    <strong className="text-2xl font-black text-field-forest">
                      {formatCurrency(displayCents)}
                    </strong>
                    {svc.recurring && (
                      <span className="ml-1 text-sm text-field-muted">
                        /{showYearly ? "year" : "month"}
                      </span>
                    )}
                    {showYearly && (
                      <p className="mt-0.5 text-xs text-field-forest">
                        {formatCurrency(yearly.effectiveMonthlyCents)}/mo billed annually
                        {yearly.savingsCents > 0
                          ? ` · Save ${formatCurrency(yearly.savingsCents)}`
                          : ""}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!effectiveSelectedId || starting}
              onClick={() => void startSelectedPlan()}
              className="rounded-xl bg-field-forest px-6 py-3 text-sm font-black text-white transition hover:bg-field-forest-raised disabled:opacity-50"
            >
              {starting ? "Preparing secure checkout…" : "Continue to payment"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
