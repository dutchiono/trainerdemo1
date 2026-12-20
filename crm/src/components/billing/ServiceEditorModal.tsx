"use client";

import { FormEvent, useState } from "react";
import {
  centsToDollarString,
  computeYearlyPricing,
  dollarsToCents,
  formatCurrency,
} from "@/lib/billing";

export type BillingServiceDTO = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  yearlyPriceCents: number | null;
  yearlyDiscountPercent: number | null;
  recurring: boolean;
  active: boolean;
};

type Props = {
  service: BillingServiceDTO | null;
  onClose: () => void;
  onSaved: () => void;
};

export function ServiceEditorModal({ service, onClose, onSaved }: Props) {
  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [recurring, setRecurring] = useState(service?.recurring ?? true);
  const [priceText, setPriceText] = useState(
    service ? centsToDollarString(service.priceCents) : "149.00",
  );

  const initialYearly = computeYearlyPricing(
    service?.priceCents ?? 14900,
    service?.yearlyPriceCents,
    service?.yearlyDiscountPercent ?? 15,
  );
  const [yearlyDiscountText, setYearlyDiscountText] = useState(
    String(service ? service.yearlyDiscountPercent ?? initialYearly.discountPercent : 15),
  );
  const [yearlyPriceText, setYearlyPriceText] = useState(
    centsToDollarString(initialYearly.yearlyCents),
  );
  const [active, setActive] = useState(service?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const monthlyCents = dollarsToCents(priceText);
  const yearlyCents = dollarsToCents(yearlyPriceText);
  const yearlySummary = computeYearlyPricing(monthlyCents, yearlyCents || null, null);

  function handleMonthlyChange(val: string) {
    setPriceText(val);
    const nextMonthly = dollarsToCents(val);
    const pct = Math.min(95, Math.max(0, Number.parseInt(yearlyDiscountText, 10) || 0));
    const computed = computeYearlyPricing(nextMonthly, null, pct);
    setYearlyPriceText(centsToDollarString(computed.yearlyCents));
  }

  function handleDiscountPctChange(val: string) {
    setYearlyDiscountText(val);
    const pct = Math.min(95, Math.max(0, Number.parseInt(val, 10) || 0));
    const computed = computeYearlyPricing(monthlyCents, null, pct);
    setYearlyPriceText(centsToDollarString(computed.yearlyCents));
  }

  function handleYearlyPriceChange(val: string) {
    setYearlyPriceText(val);
    const nextYearly = dollarsToCents(val);
    const computed = computeYearlyPricing(monthlyCents, nextYearly, null);
    setYearlyDiscountText(String(computed.discountPercent));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (monthlyCents < 50) {
      setError("Price must be at least $0.50.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        priceCents: monthlyCents,
        recurring,
        yearlyPriceCents: recurring ? Math.max(50, yearlyCents) : null,
        yearlyDiscountPercent: recurring
          ? Math.min(95, Math.max(0, Number.parseInt(yearlyDiscountText, 10) || 0))
          : null,
        active,
      };

      const res = await fetch(service ? `/api/services/${service.id}` : "/api/services", {
        method: service ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save service");
        setSaving(false);
        return;
      }
      onSaved();
    } catch {
      setError("Network error while saving service");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-3xl border border-field-line bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-field-muted">
              Services &amp; Pricing
            </p>
            <h2 className="mt-1 text-xl font-black text-field-forest">
              {service ? "Edit service or plan" : "New service or plan"}
            </h2>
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
          {/* Billing Type Toggle */}
          <div>
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-field-support-ink">
              Billing Type
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-field-surface-muted p-1">
              <button
                type="button"
                onClick={() => setRecurring(true)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  recurring
                    ? "bg-field-forest text-white shadow-sm"
                    : "text-field-support-ink hover:text-field-forest"
                }`}
              >
                Recurring (Monthly / Yearly)
              </button>
              <button
                type="button"
                onClick={() => setRecurring(false)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  !recurring
                    ? "bg-field-forest text-white shadow-sm"
                    : "text-field-support-ink hover:text-field-forest"
                }`}
              >
                One-time Service
              </button>
            </div>
          </div>

          <label className="block text-sm font-bold text-field-forest">
            Name
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={recurring ? "e.g. 1-on-1 Online Coaching" : "e.g. 12-Week Program Audit"}
              className="mt-1 w-full rounded-xl border border-field-stone px-3.5 py-2.5 text-sm font-normal focus:border-field-forest focus:outline-none"
            />
          </label>

          <label className="block text-sm font-bold text-field-forest">
            Description <span className="font-normal text-field-muted">(optional)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's included for the client…"
              className="mt-1 w-full rounded-xl border border-field-stone px-3.5 py-2 text-sm font-normal focus:border-field-forest focus:outline-none"
            />
          </label>

          {/* Pricing Inputs */}
          <div className="rounded-2xl border border-field-line bg-field-mist p-4 space-y-3">
            <label className="block text-sm font-bold text-field-forest">
              {recurring ? "Monthly Price (USD)" : "Price (USD)"}
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-field-muted">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.50"
                  required
                  value={priceText}
                  onChange={(e) => handleMonthlyChange(e.target.value)}
                  className="w-full rounded-xl border border-field-stone bg-white py-2.5 pl-7 pr-3.5 text-sm font-semibold focus:border-field-forest focus:outline-none"
                />
              </div>
            </label>

            {recurring && (
              <>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="block text-xs font-bold text-field-support-ink">
                    Yearly Discount (%)
                    <div className="relative mt-1">
                      <input
                        type="number"
                        min="0"
                        max="95"
                        step="1"
                        value={yearlyDiscountText}
                        onChange={(e) => handleDiscountPctChange(e.target.value)}
                        className="w-full rounded-xl border border-field-stone bg-white py-2 pl-3 pr-7 text-sm font-semibold focus:border-field-forest focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                        %
                      </span>
                    </div>
                  </label>

                  <label className="block text-xs font-bold text-field-support-ink">
                    Yearly Price (USD)
                    <div className="relative mt-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                        $
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.50"
                        value={yearlyPriceText}
                        onChange={(e) => handleYearlyPriceChange(e.target.value)}
                        className="w-full rounded-xl border border-field-stone bg-white py-2 pl-6 pr-3 text-sm font-semibold focus:border-field-forest focus:outline-none"
                      />
                    </div>
                  </label>
                </div>

                <div className="rounded-xl bg-field-surface-muted px-3.5 py-2.5 text-xs text-field-forest">
                  <strong>Yearly preview:</strong> {formatCurrency(yearlySummary.yearlyCents)}/yr (
                  {formatCurrency(yearlySummary.effectiveMonthlyCents)}/mo)
                  {yearlySummary.savingsCents > 0
                    ? ` · Client saves ${formatCurrency(yearlySummary.savingsCents)} (${yearlySummary.discountPercent}% off)`
                    : " · No annual discount"}
                </div>
              </>
            )}
          </div>

          {service && (
            <label className="flex items-center gap-2.5 text-sm font-medium text-[#3B3834]">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-4 rounded accent-field-forest"
              />
              Active (available when creating new invoices or subscriptions)
            </label>
          )}

          {error && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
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
              {saving ? "Saving…" : service ? "Save changes" : "Create service"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
