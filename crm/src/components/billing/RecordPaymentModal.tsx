"use client";

import { FormEvent, useState } from "react";
import {
  centsToDollarString,
  dollarsToCents,
  formatCurrency,
  PAYMENT_METHODS,
} from "@/lib/billing";

type Props = {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  balanceCents: number;
  onClose: () => void;
  onRecorded: () => void;
};

export function RecordPaymentModal({
  invoiceId,
  invoiceNumber,
  clientName,
  balanceCents,
  onClose,
  onRecorded,
}: Props) {
  const [amountText, setAmountText] = useState(centsToDollarString(balanceCents));
  const [method, setMethod] = useState<string>("ZELLE");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const amountCents = dollarsToCents(amountText);
    if (amountCents <= 0) {
      setError("Enter a payment amount greater than $0.00.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "record_payment",
          amountCents,
          method,
          note: note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not record payment");
        setSaving(false);
        return;
      }
      onRecorded();
    } catch {
      setError("Network error recording payment");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-3xl border border-field-line bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-field-muted">
              Offline Payment
            </p>
            <h2 className="mt-1 text-xl font-black text-field-forest">Record payment</h2>
            <p className="mt-0.5 text-xs text-field-muted">
              {invoiceNumber} · {clientName} · Balance {formatCurrency(balanceCents)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-field-line px-2.5 py-1 text-xs font-bold text-field-support-ink"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-sm font-bold text-field-forest">
            Amount received (USD)
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-field-muted">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={centsToDollarString(balanceCents)}
                required
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className="w-full rounded-xl border border-field-stone py-2.5 pl-7 pr-3.5 text-sm font-semibold focus:border-field-forest focus:outline-none"
              />
            </div>
          </label>

          <label className="block text-sm font-bold text-field-forest">
            Payment method
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border border-field-stone bg-white px-3.5 py-2.5 text-sm font-normal focus:border-field-forest focus:outline-none"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-bold text-field-forest">
            Reference note <span className="font-normal text-field-muted">(optional)</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Zelle received 12/04"
              className="mt-1 w-full rounded-xl border border-field-stone px-3.5 py-2.5 text-sm font-normal focus:border-field-forest focus:outline-none"
            />
          </label>

          {error && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-field-stone px-4 py-2.5 text-sm font-bold text-field-support-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-field-forest px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {saving ? "Saving…" : "Record payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
