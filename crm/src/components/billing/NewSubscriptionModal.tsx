"use client";

import { FormEvent, useState } from "react";
import {
  centsToDollarString,
  computeYearlyPricing,
  dollarsToCents,
  formatCurrency,
} from "@/lib/billing";
import type { BillingServiceDTO } from "./ServiceEditorModal";

type ClientOption = { id: string; name: string };

type Props = {
  clients: ClientOption[];
  services: BillingServiceDTO[];
  onClose: () => void;
  onCreated: () => void;
};

export function NewSubscriptionModal({ clients, services, onClose, onCreated }: Props) {
  const recurringServices = services.filter((s) => s.active && s.recurring);
  const defaultService = recurringServices[0] || null;

  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(defaultService?.id ?? "custom");
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [planName, setPlanName] = useState(defaultService?.name ?? "Online Coaching");
  const [priceText, setPriceText] = useState(
    defaultService ? centsToDollarString(defaultService.priceCents) : "149.00",
  );
  const [extraDiscountPct, setExtraDiscountPct] = useState("0");
  const [discountLabel, setDiscountLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedService = recurringServices.find((s) => s.id === serviceId) || null;
  const yearlyInfo = selectedService
    ? computeYearlyPricing(
        selectedService.priceCents,
        selectedService.yearlyPriceCents,
        selectedService.yearlyDiscountPercent,
      )
    : null;

  function selectPlan(nextId: string) {
    setServiceId(nextId);
    const svc = recurringServices.find((s) => s.id === nextId);
    if (svc) {
      setPlanName(svc.name);
      const yInfo = computeYearlyPricing(
        svc.priceCents,
        svc.yearlyPriceCents,
        svc.yearlyDiscountPercent,
      );
      setPriceText(
        centsToDollarString(interval === "year" ? yInfo.yearlyCents : svc.priceCents),
      );
      setExtraDiscountPct("0");
      setDiscountLabel(
        interval === "year" && yInfo.discountPercent > 0
          ? `Annual savings (${yInfo.discountPercent}% off)`
          : "",
      );
    }
  }

  function selectInterval(nextInterval: "month" | "year") {
    setInterval(nextInterval);
    if (selectedService && yearlyInfo) {
      setPriceText(
        centsToDollarString(
          nextInterval === "year" ? yearlyInfo.yearlyCents : selectedService.priceCents,
        ),
      );
      setExtraDiscountPct("0");
      setDiscountLabel(
        nextInterval === "year" && yearlyInfo.discountPercent > 0
          ? `Annual savings (${yearlyInfo.discountPercent}% off)`
          : "",
      );
    }
  }

  const enteredCents = dollarsToCents(priceText);
  const extraPct = Math.min(95, Math.max(0, Number.parseInt(extraDiscountPct, 10) || 0));
  const finalAmountCents =
    extraPct > 0 ? Math.round(enteredCents * (1 - extraPct / 100)) : enteredCents;

  const listReferenceCents =
    selectedService && interval === "year"
      ? selectedService.priceCents * 12
      : selectedService && interval === "month"
        ? selectedService.priceCents
        : enteredCents;

  const baseAmountCents = Math.max(listReferenceCents, finalAmountCents);
  const totalSavingsCents = Math.max(0, baseAmountCents - finalAmountCents);
  const totalDiscountPct =
    baseAmountCents > 0 && totalSavingsCents > 0
      ? Math.round((totalSavingsCents / baseAmountCents) * 100)
      : 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!clientId) {
      setError("Please select a client.");
      return;
    }
    if (finalAmountCents < 50) {
      setError("Recurring rate must be at least $0.50.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId,
          serviceId: selectedService?.id ?? null,
          planName: planName.trim(),
          interval,
          amountCents: finalAmountCents,
          baseAmountCents,
          discountPercent: totalDiscountPct > 0 ? totalDiscountPct : null,
          discountLabel: discountLabel.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create subscription");
        setSaving(false);
        return;
      }
      onCreated();
    } catch {
      setError("Network error while creating subscription");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="my-6 w-full max-w-xl rounded-3xl border border-field-line bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-field-muted">
              Recurring Autopay
            </p>
            <h2 className="mt-1 text-xl font-black text-field-forest">New recurring subscription</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-field-line px-2.5 py-1 text-xs font-bold text-field-support-ink hover:bg-field-mist"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-field-support-ink">
              Client
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-field-stone bg-white px-3.5 py-2.5 text-sm font-medium text-field-forest focus:border-field-forest focus:outline-none"
              >
                <option value="">Select client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold uppercase tracking-wider text-field-support-ink">
              Coaching Plan
              <select
                value={serviceId}
                onChange={(e) => selectPlan(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-field-stone bg-white px-3.5 py-2.5 text-sm font-medium text-field-forest focus:border-field-forest focus:outline-none"
              >
                {recurringServices.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name} ({formatCurrency(svc.priceCents)}/mo)
                  </option>
                ))}
                <option value="custom">Custom recurring plan</option>
              </select>
            </label>
          </div>

          {/* Monthly vs Yearly Visual Toggle */}
          <div>
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-field-support-ink">
              Billing Cycle
            </span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => selectInterval("month")}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  interval === "month"
                    ? "border-field-forest bg-field-forest text-white"
                    : "border-field-line bg-field-mist text-field-forest hover:border-field-stone"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-wider opacity-75">Monthly</p>
                <p className="mt-1 text-lg font-black">
                  {selectedService ? `${formatCurrency(selectedService.priceCents)}/mo` : "Per month"}
                </p>
                <p className="mt-0.5 text-[11px] opacity-75">Auto-billed every month</p>
              </button>

              <button
                type="button"
                onClick={() => selectInterval("year")}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  interval === "year"
                    ? "border-field-forest bg-field-forest text-white"
                    : "border-field-line bg-field-mist text-field-forest hover:border-field-stone"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider opacity-75">Yearly</p>
                  {yearlyInfo && yearlyInfo.discountPercent > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        interval === "year"
                          ? "bg-field-mist text-field-forest"
                          : "bg-field-surface-muted text-field-forest"
                      }`}
                    >
                      Save {yearlyInfo.discountPercent}%
                    </span>
                  )}
                </div>
                <p className="mt-1 text-lg font-black">
                  {yearlyInfo ? `${formatCurrency(yearlyInfo.yearlyCents)}/yr` : "Per year"}
                </p>
                <p className="mt-0.5 text-[11px] opacity-75">
                  {yearlyInfo
                    ? `${formatCurrency(yearlyInfo.effectiveMonthlyCents)}/mo billed annually`
                    : "Auto-billed every year"}
                </p>
              </button>
            </div>
          </div>

          {/* Editable plan name + custom rate/discount override */}
          <div className="rounded-2xl border border-field-line bg-field-mist p-4 space-y-3">
            <label className="block text-xs font-bold text-field-support-ink">
              Plan Name Shown to Client
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-field-stone bg-white px-3 py-2 text-sm text-field-forest focus:border-field-forest focus:outline-none"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-field-support-ink">
                Rate per {interval === "year" ? "Year" : "Month"} (USD)
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.50"
                    required
                    value={priceText}
                    onChange={(e) => setPriceText(e.target.value)}
                    className="w-full rounded-xl border border-field-stone bg-white py-2 pl-6 pr-3 text-sm font-semibold focus:border-field-forest focus:outline-none"
                  />
                </div>
              </label>

              <label className="block text-xs font-bold text-field-support-ink">
                Extra Client Discount (%)
                <div className="relative mt-1">
                  <input
                    type="number"
                    min="0"
                    max="95"
                    step="1"
                    value={extraDiscountPct}
                    onChange={(e) => setExtraDiscountPct(e.target.value)}
                    className="w-full rounded-xl border border-field-stone bg-white py-2 pl-3 pr-7 text-sm font-semibold focus:border-field-forest focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                    %
                  </span>
                </div>
              </label>
            </div>

            {totalSavingsCents > 0 && (
              <label className="block text-xs font-bold text-field-support-ink">
                Savings Badge Label
                <input
                  type="text"
                  value={discountLabel}
                  onChange={(e) => setDiscountLabel(e.target.value)}
                  placeholder={`e.g. Save ${totalDiscountPct}% with annual billing`}
                  className="mt-1 w-full rounded-xl border border-field-stone bg-white px-3 py-2 text-sm focus:border-field-forest focus:outline-none"
                />
              </label>
            )}
          </div>

          <div className="rounded-2xl bg-field-surface-muted px-4 py-3 text-sm text-field-forest">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">Client will be billed</span>
              <strong className="text-lg font-black">
                {formatCurrency(finalAmountCents)} / {interval === "year" ? "year" : "month"}
              </strong>
            </div>
            {totalSavingsCents > 0 && (
              <p className="mt-0.5 text-xs text-field-forest">
                Saves {formatCurrency(totalSavingsCents)} ({totalDiscountPct}% off standard rate)
              </p>
            )}
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-field-stone px-4 py-2.5 text-sm font-bold text-field-support-ink hover:bg-field-mist"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-field-forest px-5 py-2.5 text-sm font-bold text-white transition hover:bg-field-forest-raised disabled:opacity-60"
            >
              {saving ? "Creating…" : "Create checkout link"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
