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
  URGENT: "bg-[#993932] text-[#EEF0EA]",
  WARNING: "bg-[#EAD9B8] text-[#6B4A12]",
  INFO: "bg-[#E4E1D9] text-[#2A2926]",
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
      <section className="mb-8 rounded-2xl border border-[#D9D5CC] bg-white/70 p-5">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#6B665E]">Athlete alerts</p>
        <p className="mt-2 text-sm text-[#6B665E]">
          No open alerts. Exercise swaps and injury reports will appear here.
        </p>
      </section>
    );
  }

  return (
    <section className="mb-8 rounded-2xl border border-[#D9D5CC] bg-white/70">
      <div className="flex items-baseline justify-between border-b border-[#E7E4DC] px-5 py-4">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2A2926]">
          Athlete alerts · {alerts.length}
        </p>
        <span className="text-xs text-[#6B665E]">Emailed to you when created</span>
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
                  {alert.status === "UNREAD" && <span className="size-2 rounded-full bg-[#2A2926]" />}
                  <span className="text-xs text-[#6B665E]">{ago(alert.createdAt)}</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-[#2A2926]">{alert.title}</p>
                <p className="mt-0.5 text-xs text-[#6B665E]">
                  {[
                    alert.reason,
                    alert.bodyArea,
                    alert.painLevel != null ? `Pain ${alert.painLevel}/10` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {alert.details && <p className="mt-1.5 text-sm text-[#2A2926]">&ldquo;{alert.details}&rdquo;</p>}
                <input
                  value={notes[alert.id] ?? alert.trainerNote ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [alert.id]: e.target.value }))}
                  placeholder="Note back to athlete or yourself"
                  className="mt-3 w-full rounded-lg border border-[#D9D5CC] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Link
                  href={`/clients/${alert.clientId}`}
                  className="rounded-full border border-[#C7C0B3] px-3 py-1.5 text-xs font-semibold text-[#2A2926]"
                >
                  Athlete
                </Link>
                {alert.status === "UNREAD" && (
                  <button
                    disabled={busy === alert.id}
                    onClick={() => void update(alert.id, "ACKNOWLEDGED")}
                    className="rounded-full border border-[#C7C0B3] px-3 py-1.5 text-xs font-semibold text-[#2A2926] disabled:opacity-50"
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  disabled={busy === alert.id}
                  onClick={() => void update(alert.id, "RESOLVED")}
                  className="rounded-full bg-[#2A2926] px-3 py-1.5 text-xs font-semibold text-[#EEF0EA] disabled:opacity-50"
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
