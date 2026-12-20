"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function WorkoutBuilderImportButton({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setMessage("");
    setError("");
    const response = await fetch("/api/data-sync/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "import_workout_builder", sourceId }),
    });
    const result = await response.json() as { message?: string; error?: string };
    setBusy(false);
    if (!response.ok) setError(result.error || "Workout-builder import failed.");
    else {
      setMessage(result.message || "Workout-builder import complete.");
      router.refresh();
    }
  }

  return <div>
    <button type="button" disabled={busy} onClick={() => void run()} className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">
      {busy ? "Importing program…" : "Import workout builder → App"}
    </button>
    {message && <p role="status" className="mt-2 max-w-2xl text-sm font-bold text-field-forest">{message}</p>}
    {error && <p role="alert" className="mt-2 max-w-2xl text-sm font-bold text-red-800">{error}</p>}
  </div>;
}

