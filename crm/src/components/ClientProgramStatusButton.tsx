"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ClientProgramStatusButton({ assignmentId, active }: { assignmentId: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function update() { setBusy(true); const response = await fetch(`/api/program-assignments/${assignmentId}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: active ? "COMPLETED" : "ACTIVE" }) }); setBusy(false); if (response.ok) router.refresh(); }
  return <button type="button" disabled={busy} onClick={update} className="text-xs font-bold underline">{busy ? "Saving…" : active ? "Complete" : "Reopen"}</button>;
}
