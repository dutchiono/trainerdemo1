"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type SyncAction = "sync_main_to_copy_and_app" | "import_copy_to_app" | "push_app_to_copy";

export function SpreadsheetSyncControls({ hasMain }: { hasMain: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<SyncAction | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run(action: SyncAction) {
    setBusy(action);
    setMessage("");
    setError("");
    const response = await fetch("/api/data-sync/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await response.json()) as { message?: string; error?: string };
    setBusy(null);
    if (!response.ok) {
      setError(data.error || "Sync failed");
      return;
    }
    setMessage(data.message || "Sync complete.");
    router.refresh();
  }

  return (
    <section className="mb-6 rounded-2xl border border-field-stone bg-field-surface-muted p-5">
      <p className="text-xs font-black uppercase tracking-[0.18em] text-field-muted">
        Two-way sync · Working Copy Only
      </p>
      <h2 className="mt-1 text-xl font-black text-field-forest">
        Jon&apos;s Main (read-only) → Working Copy ⇄ App Library
      </h2>
      <p className="mt-1 text-sm text-field-support-ink">
        Our app never writes to Jon&apos;s Main template. Changes flow from Jon&apos;s Main into our Copy sheet and SQL, and app edits push back to our Copy sheet only.
      </p>

      <div className="mt-4 flex flex-wrap gap-3">
        {hasMain && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void run("sync_main_to_copy_and_app")}
            className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white disabled:opacity-50"
          >
            {busy === "sync_main_to_copy_and_app" ? "Syncing Main → Copy & App…" : "Sync Main → Copy & App"}
          </button>
        )}
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run("import_copy_to_app")}
          className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white disabled:opacity-50"
        >
          {busy === "import_copy_to_app" ? "Importing Copy → App…" : "Import Copy → App"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run("push_app_to_copy")}
          className="rounded-lg border border-field-muted bg-white px-4 py-2.5 text-sm font-black text-field-forest disabled:opacity-50"
        >
          {busy === "push_app_to_copy" ? "Pushing App → Copy…" : "Push App → Copy"}
        </button>
      </div>

      {message && (
        <p role="status" className="mt-3 rounded-lg bg-white px-3.5 py-2.5 text-sm font-bold text-field-forest">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}
