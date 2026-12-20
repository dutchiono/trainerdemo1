"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteClientButton({
  clientId,
  clientName,
  hasBillingHistory,
}: {
  clientId: string;
  clientName: string;
  hasBillingHistory: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function removeClient() {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/clients/${clientId}`, { method: "DELETE" });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setBusy(false);
      setError(result.error || "Could not delete client");
      return;
    }
    router.push("/clients");
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-800 hover:bg-red-50"
      >
        Delete client
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-client-title"
            className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-2xl"
          >
            <p className="text-xs font-black uppercase tracking-[.16em] text-red-700">Permanent action</p>
            <h2 id="delete-client-title" className="mt-1 text-2xl font-black">Delete {clientName}?</h2>
            {hasBillingHistory ? (
              <p className="mt-3 text-sm text-field-support-ink">
                This client has invoices or subscriptions and cannot be deleted. Billing history must remain intact.
              </p>
            ) : (
              <>
                <p className="mt-3 text-sm text-field-support-ink">
                  This permanently removes their programs, workout logs, check-ins, goals, alerts, nutrition records, and login access.
                </p>
                <label className="mt-5 grid gap-1 text-sm font-bold">
                  Type <span className="font-black">{clientName}</span> to confirm
                  <input
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    className="rounded-lg border border-field-stone px-3 py-2 font-normal"
                    autoFocus
                  />
                </label>
              </>
            )}
            {error && <p role="alert" className="mt-3 text-sm font-bold text-red-700">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setOpen(false); setConfirmation(""); setError(""); }}
                className="rounded-lg border border-field-stone px-4 py-2 font-bold"
              >
                Cancel
              </button>
              {!hasBillingHistory && (
                <button
                  type="button"
                  disabled={confirmation !== clientName || busy}
                  onClick={() => void removeClient()}
                  className="rounded-lg bg-red-700 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? "Deleting…" : "Delete permanently"}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
