"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type SourceOption = { id: string; title: string; sourceRole: string };

export function SpreadsheetSourceManager({ sources }: { sources: SourceOption[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function addSource(formData: FormData) {
    setBusy(true);
    setMessage("");
    const sourceRole = String(formData.get("sourceRole") || "REFERENCE");
    const response = await fetch("/api/data-sync/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: formData.get("url"),
        title: formData.get("title"),
        purpose: formData.get("purpose"),
        sourceRole,
        mirrorOfId: sourceRole === "HUMAN_MIRROR" ? formData.get("mirrorOfId") || undefined : undefined,
        driveFolderId: formData.get("driveFolderId") || undefined,
        autoCheck: formData.get("autoCheck") === "on",
      }),
    });
    const result = await response.json() as { error?: string; id?: string };
    if (!response.ok) { setBusy(false); return setMessage(result.error || "Could not add workbook."); }
    const check = await fetch("/api/data-sync/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceId: result.id }) });
    const checked = await check.json() as { error?: string };
    setBusy(false);
    setMessage(check.ok ? "Workbook connected and tabs discovered." : `Workbook saved, but Google could not read it: ${checked.error || "check failed"}`);
    router.refresh();
  }

  return <form action={addSource} className="grid gap-3 rounded-xl border border-field-line bg-field-mist p-4 lg:grid-cols-2">
    <label className="text-sm font-bold">Google Sheets URL<input name="url" type="url" required placeholder="https://docs.google.com/spreadsheets/d/…/edit" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal" /></label>
    <label className="text-sm font-bold">Name<input name="title" placeholder="Workout source" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal" /></label>
    <label className="text-sm font-bold">Purpose<input name="purpose" placeholder="Programs, nutrition, client data…" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal" /></label>
    <label className="text-sm font-bold">Role<select name="sourceRole" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal"><option value="SOURCE">Jon’s editable source</option><option value="HUMAN_MIRROR">Human-readable server mirror</option><option value="REFERENCE">Reference workbook</option></select></label>
    <label className="text-sm font-bold">Upstream source<select name="mirrorOfId" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal"><option value="">Not a mirror</option>{sources.filter((source) => source.sourceRole === "SOURCE").map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label>
    <label className="text-sm font-bold">Archive folder ID<input name="driveFolderId" placeholder="Google Drive folder ID" className="mt-1 w-full rounded-lg border border-field-stone bg-white px-3 py-2 font-normal" /></label>
    <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold"><input name="autoCheck" type="checkbox" /> Check automatically</label>
    <div className="lg:col-span-2"><button disabled={busy} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white disabled:opacity-60">{busy ? "Adding…" : "Add workbook"}</button>{message && <p role="status" className="mt-2 text-sm text-field-support-ink">{message}</p>}</div>
  </form>;
}
