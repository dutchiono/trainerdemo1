"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  computeYearlyPricing,
  formatCurrency,
  formatSubscriptionStatus,
  getInvoiceStatusTone,
  getSubscriptionStatusTone,
} from "@/lib/billing";
import { ServiceEditorModal, type BillingServiceDTO } from "./ServiceEditorModal";
import { NewInvoiceModal } from "./NewInvoiceModal";
import { NewSubscriptionModal } from "./NewSubscriptionModal";
import { RecordPaymentModal } from "./RecordPaymentModal";

export type BillingInvoiceDTO = {
  id: string;
  number: string;
  status: string;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  discountLabel: string | null;
  totalCents: number;
  amountPaidCents: number;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
  publicToken: string;
  clientName: string;
  lineSummary: string;
  paymentMethods: string[];
};

export type BillingSubscriptionDTO = {
  id: string;
  planName: string;
  status: string;
  interval: string;
  amountCents: number;
  baseAmountCents: number;
  discountPercent: number | null;
  discountLabel: string | null;
  currency: string;
  publicToken: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  clientName: string;
  clientId: string;
  hasStripeSubscription: boolean;
};

export type StripeStatusSummary = {
  configured: boolean;
  mode: "live" | "test" | "none";
  embeddedReady: boolean;
  webhookConfigured: boolean;
  appUrlConfigured: boolean;
};

type Props = {
  initialView: "collected" | "outstanding" | null;
  clients: Array<{ id: string; name: string }>;
  services: BillingServiceDTO[];
  invoices: BillingInvoiceDTO[];
  subscriptions: BillingSubscriptionDTO[];
  stripeStatus: StripeStatusSummary;
};

export function BillingWorkspace({
  initialView,
  clients,
  services,
  invoices,
  subscriptions,
  stripeStatus,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"invoices" | "subscriptions" | "services">("invoices");
  const [invoiceFilter, setInvoiceFilter] = useState<"ALL" | "OPEN" | "PAID" | "VOID">(
    initialView === "collected" ? "PAID" : initialView === "outstanding" ? "OPEN" : "ALL",
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState("");

  // Modals
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [showNewSubscription, setShowNewSubscription] = useState(false);
  const [editingService, setEditingService] = useState<BillingServiceDTO | "new" | null>(null);
  const [recordingPaymentFor, setRecordingPaymentFor] = useState<BillingInvoiceDTO | null>(null);
  const [showStripeChecklist, setShowStripeChecklist] = useState(false);

  // KPIs
  const collectedCents = useMemo(
    () => invoices.reduce((sum, inv) => sum + inv.amountPaidCents, 0),
    [invoices],
  );
  const outstandingCents = useMemo(
    () =>
      invoices
        .filter((inv) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(inv.status))
        .reduce((sum, inv) => sum + Math.max(0, inv.totalCents - inv.amountPaidCents), 0),
    [invoices],
  );
  const activeSubscriptions = useMemo(
    () => subscriptions.filter((sub) => sub.status === "ACTIVE"),
    [subscriptions],
  );
  const mrrCents = useMemo(
    () =>
      activeSubscriptions.reduce(
        (sum, sub) => sum + (sub.interval === "year" ? Math.round(sub.amountCents / 12) : sub.amountCents),
        0,
      ),
    [activeSubscriptions],
  );

  const filteredInvoices = useMemo(() => {
    if (invoiceFilter === "ALL") return invoices;
    if (invoiceFilter === "OPEN") {
      return invoices.filter((inv) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(inv.status));
    }
    if (invoiceFilter === "PAID") {
      return invoices.filter((inv) => inv.status === "PAID" || inv.amountPaidCents > 0);
    }
    return invoices.filter((inv) => inv.status === "VOID");
  }, [invoices, invoiceFilter]);

  async function copyUrl(id: string, path: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      setBannerError("Could not copy link to clipboard.");
    }
  }

  async function handleInvoiceAction(invoiceId: string, action: "void" | "reopen") {
    setBannerError("");
    setBusyId(invoiceId);
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Could not update invoice");
      } else {
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubscriptionAction(
    subId: string,
    action: "cancel_at_period_end" | "cancel_now" | "resume",
  ) {
    setBannerError("");
    setBusyId(subId);
    try {
      const res = await fetch(`/api/subscriptions/${subId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Could not update subscription");
      } else {
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function toggleServiceActive(svc: BillingServiceDTO) {
    setBannerError("");
    setBusyId(svc.id);
    try {
      const res = await fetch(`/api/services/${svc.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: !svc.active }),
      });
      if (!res.ok) {
        const data = await res.json();
        setBannerError(data.error || "Could not update service");
      } else {
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  const stripeBadge =
    stripeStatus.mode === "live" && stripeStatus.embeddedReady && stripeStatus.webhookConfigured
      ? { label: "Stripe Live · Embedded", tone: "bg-field-surface-muted text-field-forest border-field-stone" }
      : stripeStatus.mode === "test"
        ? { label: "Stripe Test Mode", tone: "bg-[#F3ECE0] text-[#785723] border-[#D8C8A9]" }
        : { label: "Stripe Setup Pending", tone: "bg-field-surface-muted text-field-support-ink border-field-line" };

  return (
    <div className="space-y-6">
      {/* Header row with primary actions + Stripe status */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 text-xs font-black uppercase tracking-[.18em] text-field-muted">
            MONEY
          </p>
          <h1 className="text-3xl font-black tracking-tight text-field-forest">Billing</h1>
          <p className="mt-1.5 text-sm text-field-muted">
            Manage coaching plans, yearly discounts, recurring subscriptions, and one-time invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowStripeChecklist(true)}
            className={`rounded-full border px-3.5 py-2 text-xs font-bold transition hover:opacity-85 ${stripeBadge.tone}`}
          >
            {stripeBadge.label}
          </button>
          <button
            type="button"
            onClick={() => setShowNewSubscription(true)}
            className="rounded-xl border border-field-stone bg-white px-4 py-2.5 text-sm font-bold text-field-forest transition hover:bg-field-mist"
          >
            + New Subscription
          </button>
          <button
            type="button"
            onClick={() => setShowNewInvoice(true)}
            className="rounded-xl bg-field-forest px-4 py-2.5 text-sm font-bold text-white transition hover:bg-field-forest-raised"
          >
            + New Invoice
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <small className="text-xs font-bold uppercase tracking-wider text-field-muted">
            Collected
          </small>
          <strong className="mt-2 block text-2xl font-black text-field-forest">
            {formatCurrency(collectedCents)}
          </strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <small className="text-xs font-bold uppercase tracking-wider text-field-muted">
            Outstanding
          </small>
          <strong className="mt-2 block text-2xl font-black text-field-forest">
            {formatCurrency(outstandingCents)}
          </strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <small className="text-xs font-bold uppercase tracking-wider text-field-muted">
            Est. Monthly Recurring
          </small>
          <strong className="mt-2 block text-2xl font-black text-field-forest">
            {formatCurrency(mrrCents)}
            <span className="ml-1 text-xs font-semibold text-field-muted">/mo</span>
          </strong>
        </article>
        <article className="rounded-2xl border border-field-line bg-white p-5">
          <small className="text-xs font-bold uppercase tracking-wider text-field-muted">
            Active Subscriptions
          </small>
          <strong className="mt-2 block text-2xl font-black text-field-forest">
            {activeSubscriptions.length}
            <span className="ml-1.5 text-xs font-semibold text-field-muted">
              ({subscriptions.filter((s) => s.status === "INCOMPLETE").length} pending)
            </span>
          </strong>
        </article>
      </div>

      {bannerError && (
        <div className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError("")}
            className="text-xs font-bold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line">
        <div className="flex gap-1">
          {(
            [
              { id: "invoices", label: "Invoices", count: invoices.length },
              { id: "subscriptions", label: "Subscriptions", count: subscriptions.length },
              { id: "services", label: "Services & Pricing", count: services.filter((s) => s.active).length },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative px-4 py-3 text-sm font-bold transition ${
                tab === item.id
                  ? "text-field-forest"
                  : "text-field-muted hover:text-field-forest"
              }`}
            >
              {item.label}
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  tab === item.id
                    ? "bg-field-forest text-white"
                    : "bg-field-line text-field-support-ink"
                }`}
              >
                {item.count}
              </span>
              {tab === item.id && (
                <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-field-forest" />
              )}
            </button>
          ))}
        </div>

        {tab === "invoices" && (
          <div className="flex gap-1 pb-2">
            {(["ALL", "OPEN", "PAID", "VOID"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setInvoiceFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  invoiceFilter === f
                    ? "bg-field-forest text-white"
                    : "bg-field-surface-muted text-field-support-ink hover:bg-field-line"
                }`}
              >
                {f === "ALL" ? "All" : f === "OPEN" ? "Unpaid" : f === "PAID" ? "Paid" : "Void"}
              </button>
            ))}
          </div>
        )}

        {tab === "services" && (
          <div className="pb-2">
            <button
              type="button"
              onClick={() => setEditingService("new")}
              className="rounded-xl bg-field-forest px-3.5 py-2 text-xs font-bold text-white hover:bg-field-forest-raised"
            >
              + Add Service or Plan
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: INVOICES */}
      {tab === "invoices" && (
        <div className="overflow-x-auto rounded-2xl border border-field-line bg-white">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-field-line bg-field-mist text-[11px] font-bold uppercase tracking-wider text-field-muted">
              <tr>
                <th className="p-4">Invoice</th>
                <th className="p-4">Client</th>
                <th className="p-4">Items</th>
                <th className="p-4">Total</th>
                <th className="p-4">Balance</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.map((inv) => {
                const balance = Math.max(0, inv.totalCents - inv.amountPaidCents);
                const isPayable = !["PAID", "VOID"].includes(inv.status) && balance > 0;
                return (
                  <tr key={inv.id} className="border-b border-field-line last:border-0">
                    <td className="p-4">
                      <strong className="block font-bold text-field-forest">{inv.number}</strong>
                      {inv.dueAt && (
                        <span className="text-xs text-field-muted">
                          Due{" "}
                          {new Date(inv.dueAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-medium text-field-forest">{inv.clientName}</td>
                    <td className="p-4 text-field-support-ink">
                      <span className="block">{inv.lineSummary}</span>
                      {inv.discountCents > 0 && (
                        <span className="mt-0.5 inline-block rounded-full bg-field-surface-muted px-2 py-0.5 text-[11px] font-bold text-field-forest">
                          −{formatCurrency(inv.discountCents, inv.currency)}
                          {inv.discountLabel ? ` · ${inv.discountLabel}` : " discount"}
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-bold text-field-forest">
                      {formatCurrency(inv.totalCents, inv.currency)}
                      {inv.amountPaidCents > 0 && inv.status !== "PAID" && (
                        <span className="block text-xs font-normal text-field-muted">
                          Paid {formatCurrency(inv.amountPaidCents, inv.currency)}
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-semibold text-field-forest">
                      {formatCurrency(balance, inv.currency)}
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${getInvoiceStatusTone(
                          inv.status,
                        )}`}
                      >
                        {inv.status}
                      </span>
                      {inv.paymentMethods.length > 0 && (
                        <span className="mt-1 block text-[11px] text-field-muted">
                          via {inv.paymentMethods.join(", ")}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {inv.status !== "VOID" && (
                          <>
                            <a
                              href={`/pay/${inv.publicToken}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg border border-field-stone px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist"
                            >
                              Open
                            </a>
                            <button
                              type="button"
                              onClick={() => void copyUrl(inv.id, `/pay/${inv.publicToken}`)}
                              className="rounded-lg border border-field-stone px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist"
                            >
                              {copiedId === inv.id ? "Copied" : "Copy link"}
                            </button>
                          </>
                        )}
                        {isPayable && (
                          <button
                            type="button"
                            onClick={() => setRecordingPaymentFor(inv)}
                            className="rounded-lg border border-field-stone bg-field-surface-muted px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-surface-muted"
                          >
                            Record paid
                          </button>
                        )}
                        {inv.status !== "PAID" && inv.status !== "VOID" && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => void handleInvoiceAction(inv.id, "void")}
                            className="rounded-lg border border-[#DEC7C4] px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"
                          >
                            Void
                          </button>
                        )}
                        {inv.status === "VOID" && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => void handleInvoiceAction(inv.id, "reopen")}
                            className="rounded-lg border border-field-stone px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist disabled:opacity-40"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredInvoices.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-sm font-bold text-field-forest">No invoices in this view</p>
              <p className="mt-1 text-xs text-field-muted">
                Click &ldquo;+ New Invoice&rdquo; to build a custom invoice with editable prices and discounts.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SUBSCRIPTIONS */}
      {tab === "subscriptions" && (
        <div className="overflow-x-auto rounded-2xl border border-field-line bg-white">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="border-b border-field-line bg-field-mist text-[11px] font-bold uppercase tracking-wider text-field-muted">
              <tr>
                <th className="p-4">Client</th>
                <th className="p-4">Plan</th>
                <th className="p-4">Cycle</th>
                <th className="p-4">Rate</th>
                <th className="p-4">Next Renewal</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => {
                const isYearly = sub.interval === "year";
                const savings = Math.max(0, sub.baseAmountCents - sub.amountCents);
                return (
                  <tr key={sub.id} className="border-b border-field-line last:border-0">
                    <td className="p-4 font-bold text-field-forest">{sub.clientName}</td>
                    <td className="p-4">
                      <span className="block font-semibold text-field-forest">{sub.planName}</span>
                      {savings > 0 && (
                        <span className="mt-0.5 inline-block rounded-full bg-field-surface-muted px-2 py-0.5 text-[11px] font-bold text-field-forest">
                          {sub.discountLabel ||
                            (sub.discountPercent ? `Save ${sub.discountPercent}%` : "Discounted")}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <span className="rounded-full bg-field-surface-muted px-2.5 py-1 text-xs font-bold text-[#3B3834]">
                        {isYearly ? "Yearly" : "Monthly"}
                      </span>
                    </td>
                    <td className="p-4">
                      <strong className="font-bold text-field-forest">
                        {formatCurrency(sub.amountCents, sub.currency)}/{isYearly ? "yr" : "mo"}
                      </strong>
                      {isYearly && (
                        <span className="block text-xs text-field-muted">
                          {formatCurrency(Math.round(sub.amountCents / 12), sub.currency)}/mo eq.
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-field-support-ink">
                      {sub.currentPeriodEnd
                        ? new Date(sub.currentPeriodEnd).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })
                        : "—"}
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${getSubscriptionStatusTone(
                          sub.status,
                          sub.cancelAtPeriodEnd,
                        )}`}
                      >
                        {formatSubscriptionStatus(sub.status, sub.cancelAtPeriodEnd)}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {sub.status === "INCOMPLETE" && sub.publicToken && (
                          <>
                            <a
                              href={`/pay/sub/${sub.publicToken}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg border border-field-stone px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist"
                            >
                              Open
                            </a>
                            <button
                              type="button"
                              onClick={() => void copyUrl(sub.id, `/pay/sub/${sub.publicToken}`)}
                              className="rounded-lg border border-field-stone px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist"
                            >
                              {copiedId === sub.id ? "Copied" : "Copy checkout link"}
                            </button>
                          </>
                        )}

                        {sub.status === "ACTIVE" && !sub.cancelAtPeriodEnd && (
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() =>
                              void handleSubscriptionAction(sub.id, "cancel_at_period_end")
                            }
                            className="rounded-lg border border-[#DEC7C4] px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"
                          >
                            Cancel at renewal
                          </button>
                        )}

                        {sub.status === "ACTIVE" && sub.cancelAtPeriodEnd && (
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => void handleSubscriptionAction(sub.id, "resume")}
                            className="rounded-lg border border-field-stone bg-field-surface-muted px-2.5 py-1.5 text-xs font-bold text-field-forest hover:bg-field-surface-muted disabled:opacity-40"
                          >
                            Resume plan
                          </button>
                        )}

                        {sub.status === "INCOMPLETE" && (
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => void handleSubscriptionAction(sub.id, "cancel_now")}
                            className="rounded-lg border border-[#DEC7C4] px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {subscriptions.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-sm font-bold text-field-forest">No recurring subscriptions yet</p>
              <p className="mt-1 text-xs text-field-muted">
                Create a monthly or yearly autopay plan for a client and send them a secure embedded
                Stripe checkout link.
              </p>
              <button
                type="button"
                onClick={() => setShowNewSubscription(true)}
                className="mt-4 rounded-xl bg-field-forest px-4 py-2 text-xs font-bold text-white"
              >
                + Create first subscription
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SERVICES & PRICING CATALOG */}
      {tab === "services" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {services.map((svc) => {
            const yearly = svc.recurring
              ? computeYearlyPricing(svc.priceCents, svc.yearlyPriceCents, svc.yearlyDiscountPercent)
              : null;
            return (
              <article
                key={svc.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 transition ${
                  svc.active ? "border-field-line" : "border-field-line opacity-65"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        svc.recurring
                          ? "bg-field-surface-muted text-field-forest"
                          : "bg-field-surface-muted text-field-support-ink"
                      }`}
                    >
                      {svc.recurring ? "Recurring Plan" : "One-time"}
                    </span>
                    {!svc.active && (
                      <span className="rounded-full bg-field-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase text-field-muted">
                        Archived
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 text-lg font-black text-field-forest">{svc.name}</h3>
                  {svc.description && (
                    <p className="mt-1 text-sm text-field-muted">{svc.description}</p>
                  )}

                  <div className="mt-4 rounded-xl bg-field-mist p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-field-muted">
                        {svc.recurring ? "Monthly" : "Standard rate"}
                      </span>
                      <strong className="text-xl font-black text-field-forest">
                        {formatCurrency(svc.priceCents)}
                        {svc.recurring && (
                          <span className="text-xs font-semibold text-field-muted">/mo</span>
                        )}
                      </strong>
                    </div>

                    {yearly && (
                      <div className="mt-2.5 flex items-baseline justify-between border-t border-field-line pt-2.5">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-field-muted">
                            Yearly
                          </span>
                          {yearly.discountPercent > 0 && (
                            <span className="ml-1.5 rounded-full bg-field-surface-muted px-2 py-0.5 text-[10px] font-black text-field-forest">
                              Save {yearly.discountPercent}%
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <strong className="text-base font-black text-field-forest">
                            {formatCurrency(yearly.yearlyCents)}
                            <span className="text-xs font-semibold text-field-muted">/yr</span>
                          </strong>
                          <span className="block text-[11px] text-field-muted">
                            {formatCurrency(yearly.effectiveMonthlyCents)}/mo
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-field-line pt-3.5">
                  <button
                    type="button"
                    disabled={busyId === svc.id}
                    onClick={() => void toggleServiceActive(svc)}
                    className="text-xs font-bold text-field-muted hover:text-field-forest disabled:opacity-40"
                  >
                    {svc.active ? "Archive" : "Restore"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingService(svc)}
                    className="rounded-lg border border-field-stone px-3 py-1.5 text-xs font-bold text-field-forest hover:bg-field-mist"
                  >
                    Edit pricing
                  </button>
                </div>
              </article>
            );
          })}

          <button
            type="button"
            onClick={() => setEditingService("new")}
            className="grid min-h-[210px] place-items-center rounded-2xl border-2 border-dashed border-field-stone bg-field-mist p-6 text-center transition hover:border-field-forest hover:bg-field-mist"
          >
            <div>
              <span className="block text-2xl font-black text-field-forest">+</span>
              <span className="mt-1 block text-sm font-bold text-field-forest">
                Add service or coaching plan
              </span>
              <span className="mt-0.5 block text-xs text-field-muted">
                Set monthly &amp; yearly prices or one-time packages
              </span>
            </div>
          </button>
        </div>
      )}

      {/* MODALS */}
      {showNewInvoice && (
        <NewInvoiceModal
          clients={clients}
          services={services}
          onClose={() => setShowNewInvoice(false)}
          onCreated={() => {
            setShowNewInvoice(false);
            setTab("invoices");
            router.refresh();
          }}
        />
      )}

      {showNewSubscription && (
        <NewSubscriptionModal
          clients={clients}
          services={services}
          onClose={() => setShowNewSubscription(false)}
          onCreated={() => {
            setShowNewSubscription(false);
            setTab("subscriptions");
            router.refresh();
          }}
        />
      )}

      {editingService && (
        <ServiceEditorModal
          service={editingService === "new" ? null : editingService}
          onClose={() => setEditingService(null)}
          onSaved={() => {
            setEditingService(null);
            router.refresh();
          }}
        />
      )}

      {recordingPaymentFor && (
        <RecordPaymentModal
          invoiceId={recordingPaymentFor.id}
          invoiceNumber={recordingPaymentFor.number}
          clientName={recordingPaymentFor.clientName}
          balanceCents={Math.max(
            0,
            recordingPaymentFor.totalCents - recordingPaymentFor.amountPaidCents,
          )}
          onClose={() => setRecordingPaymentFor(null)}
          onRecorded={() => {
            setRecordingPaymentFor(null);
            router.refresh();
          }}
        />
      )}

      {showStripeChecklist && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-3xl border border-field-line bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[.18em] text-field-muted">
                  Stripe Connection
                </p>
                <h2 className="mt-1 text-xl font-black text-field-forest">Payment setup checklist</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowStripeChecklist(false)}
                className="rounded-lg border border-field-line px-2.5 py-1 text-xs font-bold text-field-support-ink"
              >
                Close
              </button>
            </div>

            <ul className="mt-5 space-y-2.5 text-sm">
              {[
                {
                  ok: stripeStatus.configured,
                  label: "STRIPE_SECRET_KEY",
                  detail:
                    stripeStatus.mode === "live"
                      ? "Connected (Live mode)"
                      : stripeStatus.mode === "test"
                        ? "Connected (Test mode)"
                        : "Missing on server",
                },
                {
                  ok: stripeStatus.embeddedReady,
                  label: "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
                  detail: stripeStatus.embeddedReady
                    ? "Embedded Checkout active"
                    : "Needed to embed Stripe inline (otherwise redirects to Stripe)",
                },
                {
                  ok: stripeStatus.webhookConfigured,
                  label: "STRIPE_WEBHOOK_SECRET",
                  detail: stripeStatus.webhookConfigured
                    ? "Webhook signing configured"
                    : "Add webhook endpoint /api/stripe/webhook in Stripe Dashboard",
                },
                {
                  ok: stripeStatus.appUrlConfigured,
                  label: "APP_URL",
                  detail: stripeStatus.appUrlConfigured
                    ? "Configured"
                    : "Set to https://jontrainer.miono.live",
                },
              ].map((row) => (
                <li
                  key={row.label}
                  className="flex items-start gap-3 rounded-xl border border-field-line bg-field-mist p-3"
                >
                  <span
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-black ${
                      row.ok ? "bg-field-surface-muted text-field-forest" : "bg-[#EFE6D5] text-[#785723]"
                    }`}
                  >
                    {row.ok ? "✓" : "!"}
                  </span>
                  <div>
                    <code className="text-xs font-bold text-field-forest">{row.label}</code>
                    <p className="text-xs text-field-muted">{row.detail}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 rounded-xl bg-field-mist p-3.5 text-xs text-field-support-ink">
              <p className="font-bold text-field-forest">Webhook events to enable in Stripe:</p>
              <p className="mt-1 font-mono text-[11px] leading-relaxed">
                checkout.session.completed, invoice.paid, invoice.payment_failed,
                customer.subscription.updated, customer.subscription.deleted,
                payment_intent.payment_failed, charge.refunded
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
