"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { ThemeToggleButton } from "@/components/client/ClientAppShell";
import type { CheckInTrendRecord } from "@/components/CheckInTrends";
import { formatCurrency, formatSubscriptionStatus } from "@/lib/billing";
import { feedback, setTactileEnabled, tactileEnabled } from "@/lib/tactile";

type WorkoutHistoryItem = {
  id: string;
  templateId: string;
  href?: string;
  templateName: string;
  weekNumber: number;
  status: string;
  dateLabel: string;
  completedExercises: number;
  totalExercises: number;
  painLevel: number | null;
};

type GoalItem = {
  id: string;
  horizon: string;
  title: string;
  measurement: string | null;
};

type InvoiceItem = {
  id: string;
  number: string;
  status: string;
  totalCents: number;
  amountPaidCents: number;
  publicToken: string;
  summary: string;
};

type SubscriptionItem = {
  id: string;
  planName: string;
  status: string;
  interval: string;
  amountCents: number;
  publicToken: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
};

function MiniSparkline({
  title,
  unit,
  records,
  pick,
}: {
  title: string;
  unit: string;
  records: CheckInTrendRecord[];
  pick: (record: CheckInTrendRecord) => number | null;
}) {
  const points = [...records]
    .reverse()
    .map(pick)
    .filter((v): v is number => v != null);
  const min = points.length ? Math.min(...points) : 0;
  const max = points.length ? Math.max(...points) : 0;
  const range = max - min || 1;
  const coords = points
    .map(
      (item, idx) =>
        `${points.length === 1 ? 50 : (idx / (points.length - 1)) * 100},${34 - ((item - min) / range) * 26}`,
    )
    .join(" ");
  const latest = points.at(-1);

  return (
    <article className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
      <p className="text-xs font-bold text-[var(--c-muted)]">{title}</p>
      <strong className="mt-1 block text-xl font-black text-[var(--c-ink)]">
        {latest == null ? "—" : `${latest}${unit}`}
      </strong>
      <svg viewBox="0 0 100 40" role="img" aria-label={`${title} trend`} className="mt-2 h-12 w-full overflow-visible">
        <line x1="0" y1="34" x2="100" y2="34" stroke="var(--c-border)" strokeWidth="1" />
        {coords && (
          <polyline
            points={coords}
            fill="none"
            stroke="var(--c-accent)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <span className="text-[11px] text-[var(--c-muted)]">
        {points.length} week{points.length === 1 ? "" : "s"}
      </span>
    </article>
  );
}

export function ClientProfileView({
  fullName,
  initials,
  email,
  coachName,
  programName,
  onboardingSigned,
  isPreview,
  trends,
  workoutHistory,
  goals,
  invoices,
  subscriptions = [],
  canManageBillingPortal = false,
  deviceSettings,
  privacySettings,
}: {
  fullName: string;
  initials: string;
  email: string | null;
  coachName: string | null;
  programName: string | null;
  onboardingSigned: boolean;
  isPreview: boolean;
  trends: CheckInTrendRecord[];
  workoutHistory: WorkoutHistoryItem[];
  goals: GoalItem[];
  invoices: InvoiceItem[];
  subscriptions?: SubscriptionItem[];
  canManageBillingPortal?: boolean;
  deviceSettings?: ReactNode;
  privacySettings?: ReactNode;
}) {
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState("");
  const tactileOn = useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      window.addEventListener("jmdelo:tactile", notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener("jmdelo:tactile", notify);
      };
    },
    tactileEnabled,
    () => true,
  );

  function toggleTactile() {
    const next = !tactileOn;
    setTactileEnabled(next);
    window.dispatchEvent(new Event("jmdelo:tactile"));
    if (next) feedback("select");
  }

  async function openBillingPortal() {
    setPortalError("");
    setPortalLoading(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setPortalError(data.error || "Unable to open billing portal right now");
        setPortalLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setPortalError("Could not reach Stripe billing portal");
      setPortalLoading(false);
    }
  }

  return (
    <div className="client-stagger space-y-5">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-[var(--c-ink)]">You</h1>
        <ThemeToggleButton />
      </header>

      {/* Athlete Card */}
      <section className="flex items-center gap-4 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[var(--c-accent)] text-lg font-black text-[var(--c-accent-on)]">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-lg font-black text-[var(--c-ink)]">{fullName}</strong>
          {email && <p className="truncate text-xs text-[var(--c-muted)]">{email}</p>}
          <p className="mt-1 text-xs font-semibold text-[var(--c-accent)]">
            {coachName ? `Coach: ${coachName}` : "Coach pending"}
            {programName ? ` · ${programName}` : ""}
          </p>
        </div>
      </section>

      {deviceSettings}

      {/* Progress Trends */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">Weekly Trends</h2>
          <Link href="/check-ins" className="text-xs font-bold text-[var(--c-accent)]">
            Log check-in ›
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MiniSparkline title="Avg Weight" unit=" lb" records={trends} pick={(r) => r.averageWeight} />
          <MiniSparkline title="Weekly Sleep" unit=" hrs" records={trends} pick={(r) => r.sleepHours} />
          <MiniSparkline title="Water / day" unit=" oz" records={trends} pick={(r) => r.waterOunces} />
          <MiniSparkline title="Pain" unit="/10" records={trends} pick={(r) => r.painLevel} />
        </div>
      </section>

      {/* Workout History */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">Workout History</h2>
          <Link href="/workouts" className="text-xs font-bold text-[var(--c-accent)]">
            Training plan ›
          </Link>
        </div>

        {workoutHistory.length > 0 ? (
          <div className="mt-3 divide-y divide-[var(--c-border)]">
            {workoutHistory.map((item) => (
              <Link
                key={item.id}
                href={item.href || `/workouts/${item.templateId}?week=${item.weekNumber}`}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0 hover:opacity-85"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-sm font-bold text-[var(--c-ink)]">
                    {item.templateName}
                  </strong>
                  <span className="text-xs text-[var(--c-muted)]">
                    Week {item.weekNumber} · {item.dateLabel} · {item.completedExercises}/{item.totalExercises} exercises
                    {item.painLevel != null ? ` · Pain ${item.painLevel}/10` : ""}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                    item.status === "COMPLETED"
                      ? "bg-[var(--c-accent-soft)] text-[var(--c-accent-text)]"
                      : "bg-[var(--c-surface-muted)] text-[var(--c-muted)]"
                  }`}
                >
                  {item.status.replaceAll("_", " ")}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-[var(--c-muted)]">
            Completed workouts will appear here as you log sessions.
          </p>
        )}
      </section>

      {/* Active Goals */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--c-ink)]">My Goals</h2>
          <Link href="/onboarding?step=goals" className="text-xs font-bold text-[var(--c-accent)]">
            Edit ›
          </Link>
        </div>
        {goals.length > 0 ? (
          <ul className="mt-3 space-y-2.5">
            {goals.map((goal) => (
              <li key={goal.id} className="rounded-xl bg-[var(--c-surface-muted)] p-3 text-sm">
                <p className="text-[10px] font-black uppercase tracking-wider text-[var(--c-accent)]">
                  {goal.horizon === "FIRST_28_DAYS"
                    ? "First 28 days"
                    : goal.horizon === "MEDIUM_TERM"
                      ? "Medium term (2–3 mo)"
                      : "Long-term life"}
                </p>
                <strong className="mt-0.5 block font-bold text-[var(--c-ink)]">{goal.title}</strong>
                {goal.measurement && <p className="text-xs text-[var(--c-muted)]">{goal.measurement}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--c-muted)]">No goals set yet.</p>
        )}
      </section>

      {/* Subscriptions & Invoices / Billing */}
      {(subscriptions.length > 0 || invoices.length > 0) && (
        <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-[var(--c-ink)]">Billing &amp; Plans</h2>
            {canManageBillingPortal && !isPreview && (
              <button
                type="button"
                disabled={portalLoading}
                onClick={() => void openBillingPortal()}
                className="rounded-full border border-[var(--c-border)] px-3 py-1 text-xs font-bold text-[var(--c-ink)] hover:opacity-80 disabled:opacity-50"
              >
                {portalLoading ? "Opening…" : "Manage card & billing"}
              </button>
            )}
          </div>

          {portalError && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {portalError}
            </p>
          )}

          {subscriptions.length > 0 && (
            <div className="divide-y divide-[var(--c-border)] rounded-xl bg-[var(--c-surface-muted)] px-3.5">
              {subscriptions.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <strong className="block truncate font-bold text-[var(--c-ink)]">
                      {sub.planName}
                    </strong>
                    <span className="text-xs text-[var(--c-muted)]">
                      {formatCurrency(sub.amountCents)}/{sub.interval === "year" ? "yr" : "mo"} ·{" "}
                      {formatSubscriptionStatus(sub.status, sub.cancelAtPeriodEnd)}
                      {sub.currentPeriodEnd
                        ? ` · Renews ${new Date(sub.currentPeriodEnd).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}`
                        : ""}
                    </span>
                  </div>
                  {sub.status === "INCOMPLETE" && sub.publicToken ? (
                    <a
                      href={`/pay/sub/${sub.publicToken}`}
                      className="shrink-0 rounded-full bg-[var(--c-accent)] px-3.5 py-1.5 text-xs font-black text-[var(--c-accent-on)]"
                    >
                      Set up autopay
                    </a>
                  ) : (
                    <span className="shrink-0 rounded-full bg-[var(--c-accent-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--c-accent-text)]">
                      {formatSubscriptionStatus(sub.status, sub.cancelAtPeriodEnd)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {invoices.length > 0 && (
            <div className="divide-y divide-[var(--c-border)]">
              {invoices.map((inv) => {
                const balance = Math.max(0, inv.totalCents - inv.amountPaidCents);
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0 text-sm">
                    <div className="min-w-0">
                      <strong className="block truncate font-bold text-[var(--c-ink)]">
                        {inv.summary || inv.number}
                      </strong>
                      <span className="text-xs text-[var(--c-muted)]">
                        {inv.number} · ${(inv.totalCents / 100).toFixed(2)} · {inv.status}
                      </span>
                    </div>
                    {inv.status !== "PAID" && balance > 0 ? (
                      <a
                        href={`/pay/${inv.publicToken}`}
                        className="shrink-0 rounded-full bg-[var(--c-accent)] px-3.5 py-1.5 text-xs font-black text-[var(--c-accent-on)]"
                      >
                        Pay ${(balance / 100).toFixed(2)}
                      </a>
                    ) : (
                      <span className="rounded-full bg-[var(--c-accent-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--c-accent-text)]">
                        Paid
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {privacySettings}

      {/* Account Actions */}
      <section className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 shadow-[var(--c-shadow)] space-y-3">
        <div className="flex items-center justify-between gap-4 text-sm">
          <div>
            <span className="block font-bold text-[var(--c-ink)]">Sounds &amp; haptics</span>
            <span className="text-xs text-[var(--c-muted)]">Button feedback on this device</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={tactileOn}
            onClick={toggleTactile}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${
              tactileOn ? "bg-[var(--c-accent)]" : "bg-[var(--c-border)]"
            }`}
          >
            <span
              className={`absolute top-1 size-5 rounded-full bg-white shadow transition ${
                tactileOn ? "left-6" : "left-1"
              }`}
            />
            <span className="sr-only">Turn sounds and haptics {tactileOn ? "off" : "on"}</span>
          </button>
        </div>

        <div className="h-px bg-[var(--c-border)]" />

        <div className="flex items-center justify-between text-sm">
          <span className="font-bold text-[var(--c-ink)]">Coach–athlete agreement</span>
          <Link href="/onboarding" className="text-xs font-bold text-[var(--c-accent)]">
            {onboardingSigned ? "View signed ›" : "Complete ›"}
          </Link>
        </div>

        {!isPreview && (
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: "/client/login" })}
            className="w-full rounded-xl border border-[var(--c-miss-border)] bg-[var(--c-miss-bg)] py-3 text-sm font-bold text-[var(--c-miss-ink)] transition hover:opacity-90"
          >
            Sign out
          </button>
        )}
      </section>
    </div>
  );
}
