"use client";

import { useState } from "react";

export function PayInvoiceButton({ token, enabled }: { token: string; enabled: boolean }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function pay() {
    setLoading(true); setError("");
    const response = await fetch(`/api/pay/${token}/checkout`, { method: "POST" });
    const data = await response.json();
    if (!response.ok) { setLoading(false); return setError(data.error || "Could not open Stripe"); }
    window.location.href = data.checkoutUrl;
  }
  return <div><button onClick={pay} disabled={!enabled || loading} className="w-full rounded-xl bg-field-mist px-5 py-3 font-black text-field-forest disabled:cursor-not-allowed disabled:opacity-50">{!enabled ? "Stripe connection pending" : loading ? "Opening Stripe…" : "Pay securely with Stripe"}</button>{error && <p className="mt-3 text-sm text-red-300">{error}</p>}</div>;
}
