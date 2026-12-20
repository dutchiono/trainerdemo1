"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SpreadsheetArchiveButton({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function archive() {
    setBusy(true); setMessage("");
    const response = await fetch("/api/data-sync/archive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceId }) });
    const result = await response.json() as { error?: string; title?: string };
    setBusy(false); setMessage(response.ok ? `Archived: ${result.title}` : result.error || "Archive failed.");
    if (response.ok) router.refresh();
  }
  return <div><button type="button" onClick={archive} disabled={busy} className="rounded-lg border border-field-stone px-4 py-2 text-sm font-black disabled:opacity-60">{busy ? "Archiving…" : "Archive mirror now"}</button>{message && <p role="status" className="mt-2 max-w-xl text-sm text-field-support-ink">{message}</p>}</div>;
}
