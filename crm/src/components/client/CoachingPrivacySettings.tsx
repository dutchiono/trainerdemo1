"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CoachingPrivacySettings({ initialEnabled }: { initialEnabled: boolean }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function change() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/privacy/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save your privacy setting.");
      setEnabled(Boolean(data.enabled));
      setNotice(data.enabled ? "Optional coaching data is on." : "Optional coaching data is off.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your privacy setting.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="privacy" aria-labelledby="coaching-privacy-title" className="scroll-mt-6 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 text-[var(--c-ink)]">
      <p className="text-xs font-bold uppercase tracking-wider text-[var(--c-muted)]">Privacy</p>
      <h2 id="coaching-privacy-title" className="mt-1 text-xl font-black">Optional coaching data</h2>
      <p className="mt-2 text-sm leading-relaxed">Off unless you turn it on. If enabled, you and your coach can submit weekly wellness check-ins, daily nutrition and habit logs, body measurements for a nutrition plan, optional onboarding goals or questions, and workout pain reports or notes.</p>
      <p className="mt-2 text-sm leading-relaxed">You can turn it off at any time. That stops new optional entries; it does not delete information already saved. Your account, scheduling, billing, assigned training and basic workout logs still work.</p>
      <button type="button" role="switch" aria-checked={enabled} aria-label="Optional coaching data" disabled={saving} onClick={() => void change()} className="mt-4 min-h-11 rounded-full border border-[var(--c-border)] bg-[var(--c-surface-muted)] px-5 py-2 font-bold disabled:opacity-60">
        {saving ? "Saving…" : enabled ? "On · Turn off" : "Off · Turn on"}
      </button>
      {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{error}</p>}
    </section>
  );
}
