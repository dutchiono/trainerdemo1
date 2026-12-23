"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Coach = { id: string; name: string; role: string };

export function CoachAssignmentEditor({ clientId, assignedCoachId, assignedCoachName, coaches }: {
  clientId: string;
  assignedCoachId: string | null;
  assignedCoachName: string | null;
  coaches: Coach[];
}) {
  const router = useRouter();
  const [savedId, setSavedId] = useState(assignedCoachId ?? "");
  const [selection, setSelection] = useState(assignedCoachId ?? "");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ message: string; error: boolean } | null>(null);
  const [conflict, setConflict] = useState(false);
  const staleCoach = savedId && !coaches.some(coach => coach.id === savedId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || conflict || selection === savedId) return;
    setSaving(true);
    setResult(null);
    try {
      const response = await fetch(`/api/clients/${clientId}/coach-assignment`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ coachId: selection || null, expectedCoachId: savedId || null }),
      });
      const data = await response.json() as { coachId?: string | null; coachName?: string | null; error?: string };
      if (!response.ok) {
        setConflict(response.status === 409);
        setResult({ message: data.error || "Could not save the coach assignment.", error: true });
        return;
      }
      setSavedId(data.coachId ?? "");
      setSelection(data.coachId ?? "");
      setResult({ message: data.coachName ? `Coach assigned: ${data.coachName}.` : "Client is now unassigned.", error: false });
      router.refresh();
    } catch {
      setResult({ message: "Could not save the coach assignment. Reload and check the current coach before trying again.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return <section className="mb-6 rounded-2xl border border-field-line bg-white p-4" aria-labelledby="assigned-coach-heading">
    <h2 id="assigned-coach-heading" className="font-black">Assigned coach</h2>
    <p className="mt-1 text-sm text-field-muted">Choose an active coach from your team. Programs, check-ins and scheduled sessions stay unchanged.</p>
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={submit}>
      <div className="grid min-w-0 flex-1 basis-48 gap-1 text-sm font-bold">
        <label htmlFor="assigned-coach-picker">Coach</label>
        <select id="assigned-coach-picker" value={selection} disabled={saving || conflict} onChange={event => { setSelection(event.target.value); setResult(null); }} className="min-h-11 w-full rounded-lg border border-field-stone bg-white px-3 py-2">
          <option value="">Unassigned</option>
          {staleCoach && <option value={savedId} disabled>{assignedCoachName || "Current coach"} (unavailable)</option>}
          {coaches.map(coach => <option key={coach.id} value={coach.id}>{coach.name} ({coach.role.toLowerCase()})</option>)}
        </select>
      </div>
      <button type="submit" disabled={saving || conflict || selection === savedId} className="min-h-11 rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save coach assignment"}</button>
    </form>
    {!coaches.length && <p className="mt-2 text-sm text-field-muted">No eligible coaches are active. Add or activate a coach in Team.</p>}
    {result && <p role="status" className={`mt-2 text-sm font-bold ${result.error ? "text-red-700" : "text-field-forest"}`}>{result.message}</p>}
    {conflict && <button className="mt-2 text-sm font-bold underline" type="button" onClick={() => window.location.reload()}>Reload client</button>}
  </section>;
}
