"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type AlertDTO = {
  id: string;
  type: string;
  severity: string;
  title: string;
  details: string | null;
  reason: string | null;
  bodyArea: string | null;
  painLevel: number | null;
  status: string;
  trainerNote: string | null;
  createdAt: string;
  clientId: string;
  emailed: boolean;
};

function ago(iso: string) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

const tone: Record<string, string> = {
  URGENT: "bg-[#993932] text-field-mist",
  WARNING: "bg-[#EAD9B8] text-[#6B4A12]",
  INFO: "bg-field-line text-field-forest",
};

export function AlertInbox({ alerts }: { alerts: AlertDTO[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function update(id: string, status: "ACKNOWLEDGED" | "RESOLVED") {
    setBusy(id);
    await fetch(`/api/alerts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, trainerNote: notes[id] ?? undefined }),
    });
    setBusy(null);
    router.refresh();
  }

  if (alerts.length === 0) {
    return (
      <section className="mb-8 rounded-2xl border border-field-line bg-white/70 p-5">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-field-muted">Athlete alerts</p>
        <p className="mt-2 text-sm text-field-muted">
          No open alerts. Exercise swaps and injury reports will appear here.
        </p>
      </section>
    );
  }

  return (
    <section className="mb-8 rounded-2xl border border-field-line bg-white/70">
      <div className="flex items-baseline justify-between border-b border-field-line px-5 py-4">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-field-forest">
          Athlete alerts · {alerts.length}
        </p>
        <span className="text-xs text-field-muted">Emailed to you when created</span>
      </div>
      <ul className="divide-y divide-[#E7E4DC]">
        {alerts.map((alert) => (
          <li key={alert.id} className="px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tone[alert.severity] || tone.INFO}`}
                  >
                    {alert.severity === "INFO" ? "Swap" : alert.severity.toLowerCase()}
                  </span>
                  {alert.status === "UNREAD" && <span className="size-2 rounded-full bg-field-forest" />}
                  <span className="text-xs text-field-muted">{ago(alert.createdAt)}</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-field-forest">{alert.title}</p>
                <p className="mt-0.5 text-xs text-field-muted">
                  {[
                    alert.reason,
                    alert.bodyArea,
                    alert.painLevel != null ? `Pain ${alert.painLevel}/10` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {alert.details && <p className="mt-1.5 text-sm text-field-forest">&ldquo;{alert.details}&rdquo;</p>}
                <input
                  value={notes[alert.id] ?? alert.trainerNote ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [alert.id]: e.target.value }))}
                  placeholder="Note back to athlete or yourself"
                  className="mt-3 w-full rounded-lg border border-field-line bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Link
                  href={`/clients/${alert.clientId}`}
                  className="rounded-full border border-field-stone px-3 py-1.5 text-xs font-semibold text-field-forest"
                >
                  Athlete
                </Link>
                {alert.status === "UNREAD" && (
                  <button
                    disabled={busy === alert.id}
                    onClick={() => void update(alert.id, "ACKNOWLEDGED")}
                    className="rounded-full border border-field-stone px-3 py-1.5 text-xs font-semibold text-field-forest disabled:opacity-50"
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  disabled={busy === alert.id}
                  onClick={() => void update(alert.id, "RESOLVED")}
                  className="rounded-full bg-field-forest px-3 py-1.5 text-xs font-semibold text-field-mist disabled:opacity-50"
                >
                  Resolve
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
