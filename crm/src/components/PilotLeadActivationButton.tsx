"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PilotLeadActivationButton({ clientId, publicSignup = false }: { clientId: string; publicSignup?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function activate() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/clients/${encodeURIComponent(clientId)}/activate-pilot`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!response.ok) throw new Error((await response.json()).error || "Could not activate this athlete.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not activate this athlete.");
      setBusy(false);
    }
  }
  return (
    <section className="mb-6 rounded-2xl border border-field-line bg-white p-5">
      <h2 className="font-black">{publicSignup ? "Athlete signup verified" : "Pilot invitation accepted"}</h2>
      <p className="my-2 text-sm text-field-muted">Activate this athlete to make them available for scheduling and program assignment. This does not charge the athlete, mark anything paid, or change their privacy choices.</p>
      <button type="button" disabled={busy} onClick={() => void activate()} className="min-h-11 rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-60">{busy ? "Activating…" : publicSignup ? "Activate athlete" : "Activate pilot athlete"}</button>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </section>
  );
}
