"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  centsToDollarString,
  computeInvoiceTotals,
  dollarsToCents,
  formatCurrency,
} from "@/lib/billing";
import type { BillingServiceDTO } from "./ServiceEditorModal";

type ClientOption = { id: string; name: string };

type LineDraft = {
  key: string;
  serviceId: string | null;
  description: string;
  quantity: number;
  priceText: string;
};

type Props = {
  clients: ClientOption[];
  services: BillingServiceDTO[];
  onClose: () => void;
  onCreated: () => void;
};

let draftCounter = 1;
const nextKey = () => `line-${draftCounter++}`;

export function NewInvoiceModal({ clients, services, onClose, onCreated }: Props) {
  const activeServices = services.filter((s) => s.active);
  const firstService = activeServices[0] || null;

  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [dueAt, setDueAt] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [items, setItems] = useState<LineDraft[]>(() =>
    firstService
      ? [
          {
            key: nextKey(),
            serviceId: firstService.id,
            description: firstService.name,
            quantity: 1,
            priceText: centsToDollarString(firstService.priceCents),
          },
        ]
      : [
          {
            key: nextKey(),
            serviceId: null,
            description: "Coaching package",
            quantity: 1,
            priceText: "149.00",
          },
        ],
  );

  const [discountType, setDiscountType] = useState<"NONE" | "PERCENT" | "FIXED">("NONE");
  const [discountInput, setDiscountInput] = useState("");
  const [discountLabel, setDiscountLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const parsedItems = useMemo(
    () =>
      items.map((item) => ({
        serviceId: item.serviceId,
        description: item.description.trim(),
        quantity: Math.max(1, item.quantity),
        unitPriceCents: dollarsToCents(item.priceText),
      })),
    [items],
  );

  const parsedDiscountValue =
    discountType === "PERCENT"
      ? Math.min(100, Math.max(0, Number.parseInt(discountInput, 10) || 0))
      : discountType === "FIXED"
        ? dollarsToCents(discountInput)
        : 0;

  const totals = useMemo(
    () =>
      computeInvoiceTotals(parsedItems, {
        type: discountType === "NONE" ? null : discountType,
        value: parsedDiscountValue,
        label: discountLabel,
      }),
    [parsedItems, discountType, parsedDiscountValue, discountLabel],
  );

  function addService(service: BillingServiceDTO, useYearly = false) {
    const cents = useYearly && service.yearlyPriceCents ? service.yearlyPriceCents : service.priceCents;
    const label = useYearly ? `${service.name} (Annual)` : service.name;
    setItems((prev) => [
      ...prev,
      {
        key: nextKey(),
        serviceId: service.id,
        description: label,
        quantity: 1,
        priceText: centsToDollarString(cents),
      },
    ]);
  }

  function addCustomItem() {
    setItems((prev) => [
      ...prev,
      {
        key: nextKey(),
        serviceId: null,
        description: "",
        quantity: 1,
        priceText: "0.00",
      },
    ]);
  }

  function updateItem(key: string, patch: Partial<LineDraft>) {
    setItems((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (!clientId) {
      setError("Please select a client.");
      return;
    }
    if (parsedItems.some((item) => !item.description)) {
      setError("Every line item needs a description.");
      return;
    }
    if (totals.totalCents > 0 && totals.totalCents < 50) {
      setError("Total must be $0.00 or at least $0.50.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId,
          dueAt: dueAt || null,
          notes: notes.trim() || null,
          discountType: discountType === "NONE" ? null : discountType,
          discountValue: discountType === "NONE" ? null : parsedDiscountValue,
          discountLabel: discountLabel.trim() || null,
          items: parsedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create invoice");
        setSaving(false);
        return;
      }
      onCreated();
    } catch {
      setError("Network error while creating invoice");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="my-6 w-full max-w-2xl rounded-3xl border border-field-line bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-field-muted">
              One-Time Invoice
            </p>
            <h2 className="mt-1 text-xl font-black text-field-forest">Create invoice</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-field-line px-2.5 py-1 text-xs font-bold text-field-support-ink hover:bg-field-mist"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Client + Due date */}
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
              Due date
              <input
                type="date"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-field-stone bg-white px-3.5 py-2.5 text-sm font-medium text-field-forest focus:border-field-forest focus:outline-none"
              />
            </label>
          </div>

          {/* Quick-add services */}
          {activeServices.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-field-support-ink">
                Quick-add from your catalog
              </p>
              <div className="flex flex-wrap gap-2">
                {activeServices.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => addService(svc)}
                    className="rounded-full border border-field-line bg-field-mist px-3 py-1.5 text-xs font-bold text-field-forest-raised transition hover:border-field-forest hover:bg-field-surface-muted"
                  >
                    + {svc.name} ({formatCurrency(svc.priceCents)})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={addCustomItem}
                  className="rounded-full border border-dashed border-field-stone px-3 py-1.5 text-xs font-bold text-field-support-ink hover:border-field-forest hover:text-field-forest"
                >
                  + Custom line item
                </button>
              </div>
            </div>
          )}

          {/* Editable Line Items */}
          <div className="space-y-2.5">
            <div className="hidden grid-cols-[1fr_76px_124px_88px_36px] gap-2 px-1 text-[11px] font-bold uppercase tracking-wider text-field-muted sm:grid">
              <span>Description</span>
              <span>Qty</span>
              <span>Unit Price</span>
              <span className="text-right">Line Total</span>
              <span />
            </div>

            {items.map((item, idx) => {
              const lineTotal = Math.max(1, item.quantity) * dollarsToCents(item.priceText);
              return (
                <div
                  key={item.key}
                  className="grid gap-2 rounded-2xl border border-field-line bg-field-mist p-3 sm:grid-cols-[1fr_76px_124px_88px_36px] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <input
                    type="text"
                    required
                    value={item.description}
                    onChange={(e) => updateItem(item.key, { description: e.target.value })}
                    placeholder={`Item ${idx + 1} description`}
                    className="w-full rounded-xl border border-field-stone bg-white px-3 py-2 text-sm text-field-forest focus:border-field-forest focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    aria-label="Quantity"
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(item.key, { quantity: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full rounded-xl border border-field-stone bg-white px-3 py-2 text-sm text-field-forest focus:border-field-forest focus:outline-none"
                  />
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                      $
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Unit price"
                      value={item.priceText}
                      onChange={(e) => updateItem(item.key, { priceText: e.target.value })}
                      className="w-full rounded-xl border border-field-stone bg-white py-2 pl-6 pr-2.5 text-sm font-semibold text-field-forest focus:border-field-forest focus:outline-none"
                    />
                  </div>
                  <strong className="text-right text-sm font-bold text-field-forest">
                    {formatCurrency(lineTotal)}
                  </strong>
                  <button
                    type="button"
                    aria-label="Remove item"
                    disabled={items.length === 1}
                    onClick={() => setItems((prev) => prev.filter((row) => row.key !== item.key))}
                    className="grid size-9 place-items-center rounded-xl border border-[#DEC7C4] text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-35"
                  >
                    ×
                  </button>
                </div>
              );
            })}

            {activeServices.length === 0 && (
              <button
                type="button"
                onClick={addCustomItem}
                className="rounded-xl border border-dashed border-field-stone px-3.5 py-2 text-xs font-bold text-field-support-ink hover:border-field-forest"
              >
                + Add another line item
              </button>
            )}
          </div>

          {/* Discount */}
          <div className="rounded-2xl border border-field-line bg-field-mist p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-field-support-ink">
                Discount
              </span>
              <div className="flex gap-1 rounded-xl bg-white p-1 border border-field-line">
                {(["NONE", "PERCENT", "FIXED"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setDiscountType(type)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      discountType === type
                        ? "bg-field-forest text-white"
                        : "text-field-support-ink hover:text-field-forest"
                    }`}
                  >
                    {type === "NONE" ? "None" : type === "PERCENT" ? "% off" : "$ off"}
                  </button>
                ))}
              </div>
            </div>

            {discountType !== "NONE" && (
              <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                <div className="relative">
                  {discountType === "FIXED" && (
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                      $
                    </span>
                  )}
                  <input
                    type="number"
                    min="0"
                    max={discountType === "PERCENT" ? 100 : undefined}
                    step={discountType === "PERCENT" ? "1" : "0.01"}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder={discountType === "PERCENT" ? "15" : "25.00"}
                    className={`w-full rounded-xl border border-field-stone bg-white py-2 text-sm font-semibold focus:border-field-forest focus:outline-none ${
                      discountType === "FIXED" ? "pl-6 pr-3" : "pl-3 pr-7"
                    }`}
                  />
                  {discountType === "PERCENT" && (
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-field-muted">
                      %
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={discountLabel}
                  onChange={(e) => setDiscountLabel(e.target.value)}
                  placeholder="Label (e.g. Yearly pay-in-full, Founding rate)"
                  className="w-full rounded-xl border border-field-stone bg-white px-3 py-2 text-sm focus:border-field-forest focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Note */}
          <label className="block text-xs font-bold uppercase tracking-wider text-field-support-ink">
            Note to client <span className="font-normal normal-case text-field-muted">(optional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes, schedule details, or payment instructions."
              className="mt-1.5 w-full rounded-xl border border-field-stone px-3.5 py-2 text-sm font-normal text-field-forest focus:border-field-forest focus:outline-none"
            />
          </label>

          {/* Summary & Submit */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-field-line pt-4">
            <div className="space-y-1 text-sm">
              <div className="flex gap-6 text-field-muted">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotalCents)}</span>
              </div>
              {totals.discountCents > 0 && (
                <div className="flex gap-6 font-semibold text-field-forest">
                  <span>Discount</span>
                  <span>−{formatCurrency(totals.discountCents)}</span>
                </div>
              )}
              <div className="flex items-baseline gap-6 pt-0.5 text-lg font-black text-field-forest">
                <span>Total</span>
                <span>{formatCurrency(totals.totalCents)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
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
                {saving ? "Creating…" : "Create invoice"}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
