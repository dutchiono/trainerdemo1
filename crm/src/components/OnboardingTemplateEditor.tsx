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

const input = "rounded-lg border border-[#C7C0B3] bg-white px-3 py-2";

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
      <section className="overflow-hidden rounded-2xl border border-[#D9D5CC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9D5CC] bg-[#F6F6F2] p-4">
          <div>
            <h2 className="font-black text-[#2A2926]">Plan &amp; Payment Step (Billing)</h2>
            <p className="text-sm text-[#6B665E]">
              Optionally collect payment via Embedded Stripe Checkout right inside onboarding, with
              dynamic plan options per program.
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-full border border-[#C5BEB1] bg-white px-4 py-2 text-sm font-bold text-[#2A2926]">
            <input
              type="checkbox"
              checked={billing.enabled}
              onChange={(e) => patchBilling({ enabled: e.target.checked })}
              className="size-4 accent-[#2A2926]"
            />
            {billing.enabled ? "Enabled in onboarding" : "Disabled"}
          </label>
        </div>

        {billing.enabled && (
          <div className="space-y-5 p-5">
            {/* Mode + Yearly Toggle */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-bold text-[#2A2926]">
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
                <label className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-[#D9D5CC] bg-[#F6F6F2] px-4 py-2.5 text-sm font-bold text-[#2A2926]">
                  <input
                    type="checkbox"
                    checked={billing.allowYearlyToggle}
                    onChange={(e) => patchBilling({ allowYearlyToggle: e.target.checked })}
                    className="size-4 accent-[#2A2926]"
                  />
                  <span>
                    Show Monthly / Yearly toggle
                    <span className="block text-xs font-normal text-[#6B665E]">
                      Automatically displays yearly discounts set on each recurring plan
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* Step Heading + Description */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="grid gap-1 text-sm font-bold text-[#2A2926]">
                Step heading
                <input
                  value={billing.heading}
                  onChange={(e) => patchBilling({ heading: e.target.value })}
                  className={`${input} font-normal`}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold text-[#2A2926]">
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
              <div className="rounded-2xl border border-[#DFDCD4] bg-[#FAF9F6] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[#2A2926]">
                      Default plans offered in onboarding
                    </h3>
                    <p className="text-xs text-[#6B665E]">
                      Leave all unchecked to offer every active service, or pick specific defaults.
                    </p>
                  </div>
                  <Link
                    href="/billing"
                    className="text-xs font-bold text-[#2A2926] underline hover:opacity-80"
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
                              ? "border-[#2A2926] bg-[#2A2926] text-white"
                              : "border-[#CBC5B9] bg-white text-[#2A2926] hover:border-[#2A2926]"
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
                  <p className="text-xs text-[#6B665E]">
                    No active services yet. Create plans on the Billing page first.
                  </p>
                )}
              </div>
            )}

            {/* Dynamic Per-Program Overrides */}
            {programs.length > 0 && (
              <div className="rounded-2xl border border-[#DFDCD4] bg-white">
                <div className="border-b border-[#DFDCD4] bg-[#F6F6F2] px-4 py-3">
                  <h3 className="text-sm font-black text-[#2A2926]">
                    Per-program billing overrides
                  </h3>
                  <p className="text-xs text-[#6B665E]">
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
                            <strong className="text-sm font-bold text-[#2A2926]">
                              {prog.name}
                            </strong>
                            <span className="ml-2 rounded-full bg-[#ECECE6] px-2 py-0.5 text-[10px] font-bold uppercase text-[#524E48]">
                              {prog.status}
                            </span>
                          </div>

                          <div className="flex gap-1 rounded-xl border border-[#D9D5CC] bg-[#F6F6F2] p-1">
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
                                    ? "bg-[#2A2926] text-white"
                                    : "text-[#524E48] hover:text-[#2A2926]"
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
                                      ? "border-[#2A2926] bg-[#EAE6DD] text-[#2A2926]"
                                      : "border-[#D2CDC2] bg-white text-[#524E48] hover:border-[#BDB2A1]"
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

      <section className="overflow-hidden rounded-2xl border border-[#D9D5CC] bg-white">
        <div className="border-b border-[#D9D5CC] bg-[#F6F6F2] p-4">
          <h2 className="font-black">Coach commitments</h2>
          <p className="text-sm text-[#6B665E]">Shown to every athlete during onboarding.</p>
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
        <div className="border-t border-[#D9D5CC] p-4">
          <button
            type="button"
            onClick={() =>
              setContent((current) => ({
                ...current,
                coachCommitments: [...current.coachCommitments, ""],
              }))
            }
            className="rounded-lg border border-[#BDB2A1] px-3 py-2 font-bold"
          >
            Add commitment
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#D9D5CC] bg-white">
        <div className="border-b border-[#D9D5CC] bg-[#F6F6F2] p-4">
          <h2 className="font-black">Athlete commitments</h2>
          <p className="text-sm text-[#6B665E]">
            The five required acknowledgements shared by every client.
          </p>
        </div>
        <div className="divide-y divide-[#E7E4DC]">
          {content.athleteCommitments.map((item, index) => (
            <label key={item.key} className="grid gap-2 p-4">
              <span className="text-sm font-bold uppercase text-[#6B665E]">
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

      <section className="overflow-hidden rounded-2xl border border-[#D9D5CC] bg-white">
        <div className="border-b border-[#D9D5CC] bg-[#F6F6F2] p-4">
          <h2 className="font-black">Weekly check-in prompts</h2>
          <p className="text-sm text-[#6B665E]">
            These labels are reused for every weekly record. Average weight remains first.
          </p>
        </div>
        <div className="divide-y divide-[#E7E4DC]">
          {content.checkInPrompts.map((item, index) => (
            <div key={item.key} className="grid gap-3 p-4 md:grid-cols-[56px_1fr_1fr]">
              <strong className="grid size-10 place-items-center rounded-full bg-[#EAE6DD] text-[#2A2926]">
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

      <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-[#BDB2A1] bg-[#EAE6DD] p-4 shadow-lg">
        {message && (
          <p role="status" className="mr-auto text-sm font-bold">
            {message}
          </p>
        )}
        <span className="text-sm text-[#524E48]">
          Referenced by every client onboarding and weekly check-in.
        </span>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-[#2A2926] px-5 py-3 font-black text-white disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save onboarding setup"}
        </button>
      </div>
    </div>
  );
}
