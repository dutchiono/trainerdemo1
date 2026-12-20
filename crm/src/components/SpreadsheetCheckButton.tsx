"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SpreadsheetCheckButton({ sourceId, label = "Read Google sheet now" }: { sourceId?: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function check() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/data-sync/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceId }) });
      const result = await response.json() as { error?: string; setup?: string; status?: string; issueCount?: number };
      if (!response.ok) setMessage([result.error, result.setup].filter(Boolean).join(" "));
      else setMessage(result.status === "IN_SYNC" ? "No spreadsheet changes." : `Changes staged for review${result.issueCount ? ` · ${result.issueCount} issue${result.issueCount === 1 ? "" : "s"}` : ""}.`);
      router.refresh();
    } catch {
      setMessage("Could not reach the sync service.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="flex flex-col items-start gap-2"><button type="button" onClick={check} disabled={busy} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:cursor-wait disabled:opacity-60">{busy ? "Reading…" : label}</button>{message && <p role="status" className="max-w-xl text-sm text-field-support-ink">{message}</p>}</div>;
}
