"use client";

import Link from "next/link";
import { useState } from "react";
import {
  SKIP_PROGRAM_BILLING,
  type OnboardingBillingConfig,
  type OnboardingBillingMode,
  type OnboardingTemplateContent,
} from "@/data/onboarding-template";
import { computeYearlyPricing, formatCurrency } from "@/lib/billing";

type ServiceOption = {
  id: string;
  name: string;
  priceCents: number;
  yearlyPriceCents: number | null;
  yearlyDiscountPercent: number | null;
  recurring: boolean;
};

type ProgramOption = {
  id: string;
  name: string;
  status: string;
};

const input = "rounded-lg border border-field-stone bg-white px-3 py-2";

export function OnboardingTemplateEditor({
  initial,
  services,
  programs,
}: {
  initial: OnboardingTemplateContent;
  services: ServiceOption[];
  programs: ProgramOption[];
}) {
  const [content, setContent] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const billing = content.billing;

  function patchBilling(patch: Partial<OnboardingBillingConfig>) {
    setContent((current) => ({
      ...current,
      billing: { ...current.billing, ...patch },
    }));
  }

  function toggleDefaultService(serviceId: string) {
    const exists = billing.defaultServiceIds.includes(serviceId);
    patchBilling({
      defaultServiceIds: exists
        ? billing.defaultServiceIds.filter((id) => id !== serviceId)
        : [...billing.defaultServiceIds, serviceId],
    });
  }

  function setProgramMode(programId: string, mode: "default" | "skip" | "custom") {
    const nextMap = { ...billing.programServiceMap };
    if (mode === "default") {
      delete nextMap[programId];
    } else if (mode === "skip") {
      nextMap[programId] = [SKIP_PROGRAM_BILLING];
    } else {
      const fallback =
        billing.defaultServiceIds.length > 0
          ? [...billing.defaultServiceIds]
          : services.slice(0, 1).map((s) => s.id);
      nextMap[programId] = fallback;
    }
    patchBilling({ programServiceMap: nextMap });
  }

  function toggleProgramService(programId: string, serviceId: string) {
    const currentList = (billing.programServiceMap[programId] || []).filter(
      (id) => id !== SKIP_PROGRAM_BILLING,
    );
    const exists = currentList.includes(serviceId);
    const updated = exists
      ? currentList.filter((id) => id !== serviceId)
      : [...currentList, serviceId];
    const nextMap = { ...billing.programServiceMap };
    if (updated.length === 0) {
      delete nextMap[programId];
    } else {
      nextMap[programId] = updated;
    }
    patchBilling({ programServiceMap: nextMap });
  }

  async function save() {
    setSaving(true);
    setMessage("");
    const response = await fetch("/api/onboarding/setup", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(content),
    });
    const result = (await response.json()) as { error?: string };
    setMessage(
      response.ok ? "Onboarding setup saved." : result.error || "Could not save onboarding setup",
    );
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      {/* Dynamic Billing & Program Plans Section */}
      <section className="overflow-hidden rounded-2xl border border-field-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line bg-field-mist p-4">
          <div>
            <h2 className="font-black text-field-forest">Plan &amp; Payment Step (Billing)</h2>
            <p className="text-sm text-field-muted">
              Optionally collect payment via Embedded Stripe Checkout right inside onboarding, with
              dynamic plan options per program.
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-full border border-field-stone bg-white px-4 py-2 text-sm font-bold text-field-forest">
            <input
              type="checkbox"
              checked={billing.enabled}
              onChange={(e) => patchBilling({ enabled: e.target.checked })}
              className="size-4 accent-field-forest"
            />
            {billing.enabled ? "Enabled in onboarding" : "Disabled"}
          </label>
        </div>

        {billing.enabled && (
          <div className="space-y-5 p-5">
            {/* Mode + Yearly Toggle */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-bold text-field-forest">
                How should onboarding handle billing?
                <select
                  value={billing.mode}
                  onChange={(e) =>
                    patchBilling({ mode: e.target.value as OnboardingBillingMode })
                  }
                  className={`${input} font-normal`}
                >
                  <option value="assigned_or_select">
                    Use pre-assigned invoice/subscription first, otherwise let athlete pick a plan
                  </option>
                  <option value="assigned_only">
                    Only show an invoice or subscription Jon already assigned
                  </option>
                  <option value="select_plan">
                    Always let the athlete choose from the plans below
                  </option>
                </select>
              </label>

              <div className="flex items-end">
                <label className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-field-line bg-field-mist px-4 py-2.5 text-sm font-bold text-field-forest">
                  <input
                    type="checkbox"
                    checked={billing.allowYearlyToggle}
                    onChange={(e) => patchBilling({ allowYearlyToggle: e.target.checked })}
                    className="size-4 accent-field-forest"
                  />
                  <span>
                    Show Monthly / Yearly toggle
                    <span className="block text-xs font-normal text-field-muted">
                      Automatically displays yearly discounts set on each recurring plan
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* Step Heading + Description */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-field-forest">
                Step heading
                <input
                  value={billing.heading}
                  onChange={(e) => patchBilling({ heading: e.target.value })}
                  className={`${input} font-normal`}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold text-field-forest">
                Step helper text
                <input
                  value={billing.description}
                  onChange={(e) => patchBilling({ description: e.target.value })}
                  className={`${input} font-normal`}
                />
              </label>
            </div>

            {/* Default Selectable Plans */}
            {billing.mode !== "assigned_only" && (
              <div className="rounded-2xl border border-field-line bg-field-mist p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-field-forest">
                      Default plans offered in onboarding
                    </h3>
                    <p className="text-xs text-field-muted">
                      Leave all unchecked to offer every active service, or pick specific defaults.
                    </p>
                  </div>
                  <Link
                    href="/billing"
                    className="text-xs font-bold text-field-forest underline hover:opacity-80"
                  >
                    Edit prices in Billing →
                  </Link>
                </div>

                {services.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {services.map((svc) => {
                      const selected = billing.defaultServiceIds.includes(svc.id);
                      const yearly = svc.recurring
                        ? computeYearlyPricing(
                            svc.priceCents,
                            svc.yearlyPriceCents,
                            svc.yearlyDiscountPercent,
                          )
                        : null;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => toggleDefaultService(svc.id)}
                          className={`rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                            selected
                              ? "border-field-forest bg-field-forest text-white"
                              : "border-field-stone bg-white text-field-forest hover:border-field-forest"
                          }`}
                        >
                          <strong className="block font-bold">{svc.name}</strong>
                          <span className="opacity-80">
                            {formatCurrency(svc.priceCents)}
                            {svc.recurring ? "/mo" : " one-time"}
                            {yearly && yearly.discountPercent > 0
                              ? ` · Yearly -${yearly.discountPercent}%`
                              : ""}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-field-muted">
                    No active services yet. Create plans on the Billing page first.
                  </p>
                )}
              </div>
            )}

            {/* Dynamic Per-Program Overrides */}
            {programs.length > 0 && (
              <div className="rounded-2xl border border-field-line bg-white">
                <div className="border-b border-field-line bg-field-mist px-4 py-3">
                  <h3 className="text-sm font-black text-field-forest">
                    Per-program billing overrides
                  </h3>
                  <p className="text-xs text-field-muted">
                    Tailor which plans show up based on the program an athlete is assigned to — or
                    skip billing for comped/offline programs.
                  </p>
                </div>

                <div className="divide-y divide-[#E7E4DC]">
                  {programs.map((prog) => {
                    const mapped = billing.programServiceMap[prog.id];
                    const ruleMode: "default" | "skip" | "custom" = !mapped
                      ? "default"
                      : mapped.includes(SKIP_PROGRAM_BILLING)
                        ? "skip"
                        : "custom";

                    return (
                      <div key={prog.id} className="space-y-2.5 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <strong className="text-sm font-bold text-field-forest">
                              {prog.name}
                            </strong>
                            <span className="ml-2 rounded-full bg-field-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase text-field-support-ink">
                              {prog.status}
                            </span>
                          </div>

                          <div className="flex gap-1 rounded-xl border border-field-line bg-field-mist p-1">
                            {(
                              [
                                { id: "default", label: "Use defaults" },
                                { id: "custom", label: "Custom plans" },
                                { id: "skip", label: "Skip billing" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setProgramMode(prog.id, opt.id)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                                  ruleMode === opt.id
                                    ? "bg-field-forest text-white"
                                    : "text-field-support-ink hover:text-field-forest"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {ruleMode === "custom" && services.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {services.map((svc) => {
                              const checked = (mapped || []).includes(svc.id);
                              return (
                                <button
                                  key={svc.id}
                                  type="button"
                                  onClick={() => toggleProgramService(prog.id, svc.id)}
                                  className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                    checked
                                      ? "border-field-forest bg-field-surface-muted text-field-forest"
                                      : "border-field-line bg-white text-field-support-ink hover:border-field-stone"
                                  }`}
                                >
                                  {checked ? "✓ " : "+ "}
                                  {svc.name} ({formatCurrency(svc.priceCents)}
                                  {svc.recurring ? "/mo" : ""})
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-field-line bg-white">
        <div className="border-b border-field-line bg-field-mist p-4">
          <h2 className="font-black">Coach commitments</h2>
          <p className="text-sm text-field-muted">Shown to every athlete during onboarding.</p>
        </div>
        <div className="divide-y divide-[#E7E4DC]">
          {content.coachCommitments.map((item, index) => (
            <div key={index} className="flex gap-3 p-4">
              <textarea
                aria-label={`Coach commitment ${index + 1}`}
                value={item}
                onChange={(event) =>
                  setContent((current) => ({
                    ...current,
                    coachCommitments: current.coachCommitments.map((entry, itemIndex) =>
                      itemIndex === index ? event.target.value : entry,
                    ),
                  }))
                }
                className={`${input} min-h-20 flex-1`}
              />
              <button
                type="button"
                onClick={() =>
                  setContent((current) => ({
                    ...current,
                    coachCommitments: current.coachCommitments.filter(
                      (_, itemIndex) => itemIndex !== index,
                    ),
                  }))
                }
                className="self-start rounded-lg border border-red-200 px-3 py-2 font-bold text-red-700"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <div className="border-t border-field-line p-4">
          <button
            type="button"
            onClick={() =>
              setContent((current) => ({
                ...current,
                coachCommitments: [...current.coachCommitments, ""],
              }))
            }
            className="rounded-lg border border-field-stone px-3 py-2 font-bold"
          >
            Add commitment
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-field-line bg-white">
        <div className="border-b border-field-line bg-field-mist p-4">
          <h2 className="font-black">Athlete commitments</h2>
          <p className="text-sm text-field-muted">
            The five required acknowledgements shared by every client.
          </p>
        </div>
        <div className="divide-y divide-[#E7E4DC]">
          {content.athleteCommitments.map((item, index) => (
            <label key={item.key} className="grid gap-2 p-4">
              <span className="text-sm font-bold uppercase text-field-muted">
                {item.key.replace("Acknowledged", "")}
              </span>
              <textarea
                value={item.label}
                onChange={(event) =>
                  setContent((current) => ({
                    ...current,
                    athleteCommitments: current.athleteCommitments.map((entry, itemIndex) =>
                      itemIndex === index ? { ...entry, label: event.target.value } : entry,
                    ),
                  }))
                }
                className={`${input} min-h-20`}
              />
            </label>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-field-line bg-white">
        <div className="border-b border-field-line bg-field-mist p-4">
          <h2 className="font-black">Weekly check-in prompts</h2>
          <p className="text-sm text-field-muted">
            These labels are reused for every weekly record. Average weight remains first.
          </p>
        </div>
        <div className="divide-y divide-[#E7E4DC]">
          {content.checkInPrompts.map((item, index) => (
            <div key={item.key} className="grid gap-3 p-4 md:grid-cols-[56px_1fr_1fr]">
              <strong className="grid size-10 place-items-center rounded-full bg-field-surface-muted text-field-forest">
                {index + 1}
              </strong>
              <label className="grid gap-1 text-sm font-bold">
                Question
                <input
                  value={item.title}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      checkInPrompts: current.checkInPrompts.map((entry, itemIndex) =>
                        itemIndex === index ? { ...entry, title: event.target.value } : entry,
                      ),
                    }))
                  }
                  className={input}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Help text
                <input
                  value={item.hint}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      checkInPrompts: current.checkInPrompts.map((entry, itemIndex) =>
                        itemIndex === index ? { ...entry, hint: event.target.value } : entry,
                      ),
                    }))
                  }
                  className={input}
                />
              </label>
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-field-stone bg-field-surface-muted p-4 shadow-lg">
        {message && (
          <p role="status" className="mr-auto text-sm font-bold">
            {message}
          </p>
        )}
        <span className="text-sm text-field-support-ink">
          Referenced by every client onboarding and weekly check-in.
        </span>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-field-forest px-5 py-3 font-black text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save onboarding setup"}
        </button>
      </div>
    </div>
  );
}
