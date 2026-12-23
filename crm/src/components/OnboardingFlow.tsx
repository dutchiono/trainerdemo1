"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CheckInTrends, type CheckInTrendRecord } from "@/components/CheckInTrends";
import {
  resolveOnboardingProgramServices,
  type OnboardingTemplateContent,
} from "@/data/onboarding-template";
import {
  OnboardingBillingStep,
  type OnboardingBillingContext,
  type OnboardingServiceOption,
} from "@/components/billing/OnboardingBillingStep";

type ClientOption = { id: string; name: string; optionalDataEnabled: boolean };
type Horizon = "LONG_TERM" | "MEDIUM_TERM" | "FIRST_28_DAYS";
type GoalDraft = { id: string; horizon: Horizon; title: string; measurement: string; targetDate: string };
type AgreementState = {
  communicationAcknowledged: boolean;
  checkInScheduleAcknowledged: boolean;
  photoConsistencyAcknowledged: boolean;
  officeHoursAcknowledged: boolean;
  replyStructureAcknowledged: boolean;
  acknowledgedName: string;
  questions: string;
};
type WeeklyState = {
  weekOf: string;
  averageWeight: string;
  weekReflection: string;
  trainingWins: string;
  lifeWins: string;
  habitsSupported: string;
  habitsSuppressed: string;
  painLevel: number;
  painReflection: string;
  hungerLevel: number;
  waterOunces: string;
  totalSleepHours: string;
  selfImage: string;
  internalDialogue: string;
  directionReflection: string;
};

const onboardingSteps = [{ id: 0, label: "Expectations" }, { id: 2, label: "Athlete goals" }, { id: 3, label: "Review" }];
const answerClass = "mt-2 w-full rounded-xl border border-field-stone bg-field-mist px-4 py-3 text-base text-field-forest placeholder:text-field-muted";
const initialAgreement: AgreementState = { communicationAcknowledged: false, checkInScheduleAcknowledged: false, photoConsistencyAcknowledged: false, officeHoursAcknowledged: false, replyStructureAcknowledged: false, acknowledgedName: "", questions: "" };
const initialGoals = (): GoalDraft[] => [
  { id: "long-1", horizon: "LONG_TERM", title: "", measurement: "", targetDate: "" },
  { id: "medium-1", horizon: "MEDIUM_TERM", title: "", measurement: "", targetDate: "" },
  { id: "short-1", horizon: "FIRST_28_DAYS", title: "", measurement: "", targetDate: "" },
];

const goalMeta: Record<Horizon, { title: string; prompt: string; timing: string }> = {
  LONG_TERM: { title: "Long-term life", prompt: "How do you want to live, move and feel when this work is paying off?", timing: "The life you are building toward" },
  MEDIUM_TERM: { title: "Medium goals", prompt: "What focus should come next after the first month builds momentum?", timing: "About 2–3 months" },
  FIRST_28_DAYS: { title: "First 28 days", prompt: "What is the easiest measurable win that moves you in that direction now?", timing: "Short, specific and achievable" },
};

const goalSuggestions: Record<Horizon, string[]> = {
  LONG_TERM: ["Move confidently without pain", "Build a sustainable active life", "Feel strong and capable in my body"],
  MEDIUM_TERM: ["Begin a strength block", "Continue steady fat loss", "Focus on athletic performance"],
  FIRST_28_DAYS: ["Complete 4 pain-free workouts", "Practice one new movement", "Record 21 days of supportive habits", "Lose about 8 lb"],
};

function agreementComplete(agreement: AgreementState) {
  return agreement.communicationAcknowledged && agreement.checkInScheduleAcknowledged &&
    agreement.photoConsistencyAcknowledged && agreement.officeHoursAcknowledged &&
    agreement.replyStructureAcknowledged && agreement.acknowledgedName.trim().length >= 2;
}

function blankWeekly(today: string): WeeklyState {
  return { weekOf: today, averageWeight: "", weekReflection: "", trainingWins: "", lifeWins: "", habitsSupported: "", habitsSuppressed: "", painLevel: 1, painReflection: "", hungerLevel: 3, waterOunces: "", totalSleepHours: "", selfImage: "", internalDialogue: "", directionReflection: "" };
}

function Question({ number, title, hint, children }: { number: string; title: string; hint?: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-field-line bg-white p-5 text-field-forest"><div className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-field-surface-muted text-sm font-black text-field-forest">{number}</span><div><h3 className="font-black">{title}</h3>{hint && <p className="mt-1 text-sm text-field-muted">{hint}</p>}</div></div><div className="mt-4">{children}</div></section>;
}

export function OnboardingFlow({
  clients,
  today,
  lockedClient = false,
  isAthlete = false,
  template,
  checkInOnly = false,
  initialStep = 0,
  services = [],
  stripeConfigured = false,
  allowPaymentSimulation = false,
  stripePublishableKey = null,
  stripeMode = "none",
}: {
  clients: ClientOption[];
  today: string;
  lockedClient?: boolean;
  isAthlete?: boolean;
  template: OnboardingTemplateContent;
  checkInOnly?: boolean;
  initialStep?: number;
  services?: OnboardingServiceOption[];
  stripeConfigured?: boolean;
  allowPaymentSimulation?: boolean;
  stripePublishableKey?: string | null;
  stripeMode?: "live" | "test" | "none";
}) {
  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const [step, setStep] = useState(checkInOnly ? 1 : initialStep);
  const [agreement, setAgreement] = useState<AgreementState>(initialAgreement);
  const [weekly, setWeekly] = useState<WeeklyState>(() => blankWeekly(today));
  const [goals, setGoals] = useState<GoalDraft[]>(initialGoals);
  const [billingContext, setBillingContext] = useState<OnboardingBillingContext | null>(null);
  const [breath, setBreath] = useState({ running: false, complete: false, round: 0, phase: "Ready", remaining: 0 });
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const [loadedClientId, setLoadedClientId] = useState("");
  const [completedClientId, setCompletedClientId] = useState("");
  const [editingClientId, setEditingClientId] = useState(initialStep === 2 ? clients[0]?.id : "");
  const isComplete = Boolean(!checkInOnly && clientId && completedClientId === clientId && editingClientId !== clientId && step !== 4);
  useEffect(() => {
    if (isComplete) confirmation.current?.focus();
  }, [isComplete]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [weeklySaving, setWeeklySaving] = useState(false);
  const [history, setHistory] = useState<CheckInTrendRecord[]>([]);

  const selectedClient = clients.find((client) => client.id === clientId);
  const optionalEnabled = selectedClient?.optionalDataEnabled === true;
  const canSubmit = agreementComplete(agreement);
  const prompt = (key: string, fallback: string) => template.checkInPrompts.find((item) => item.key === key) || { title: fallback, hint: "" };

  useEffect(() => {
    if (!breath.running) return;
    const timer = window.setTimeout(() => {
      if (breath.remaining > 1) return setBreath((current) => ({ ...current, remaining: current.remaining - 1 }));
      if (breath.phase === "Inhale") return setBreath((current) => ({ ...current, phase: "Exhale", remaining: 8 }));
      if (breath.round < 2) return setBreath({ running: true, complete: false, round: breath.round + 1, phase: "Inhale", remaining: 4 });
      setBreath({ running: false, complete: true, round: 2, phase: "Complete", remaining: 0 });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [breath]);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    async function loadOnboarding() {
      await Promise.resolve();
      if (!active) return;
      setError(""); setSuccess("");
      // Never keep sensitive drafts in durable browser storage (including legacy drafts).
      try { window.localStorage.removeItem(`trainer-onboarding:${clientId}`); } catch { /* Storage is optional. */ }
      try {
        const response = await fetch(`/api/onboarding?clientId=${encodeURIComponent(clientId)}`);
        if (!response.ok) throw new Error("Could not load onboarding");
        const data = await response.json();
        if (!active) return;
        const savedAgreement: AgreementState = data.agreement ? {
          communicationAcknowledged: data.agreement.communicationAcknowledged,
          checkInScheduleAcknowledged: data.agreement.checkInScheduleAcknowledged,
          photoConsistencyAcknowledged: data.agreement.photoConsistencyAcknowledged,
          officeHoursAcknowledged: data.agreement.officeHoursAcknowledged,
          replyStructureAcknowledged: data.agreement.replyStructureAcknowledged,
          acknowledgedName: data.agreement.acknowledgedName,
          questions: data.agreement.questions || "",
        } : initialAgreement;
        setAgreement(savedAgreement);
        if (!checkInOnly && data.agreement?.acknowledgedAt && agreementComplete(savedAgreement)) {
          setCompletedClientId(clientId);
        }
        const latestWeek = data.weekly?.weekOf?.slice(0, 10);
        setWeekly(latestWeek === today ? {
          weekOf: today, averageWeight: String(data.weekly.averageWeight ?? ""), weekReflection: data.weekly.weekReflection || "", trainingWins: data.weekly.trainingWins || "", lifeWins: data.weekly.lifeWins || "", habitsSupported: data.weekly.habitsSupported || "", habitsSuppressed: data.weekly.habitsSuppressed || "", painLevel: data.weekly.painLevel || 1, painReflection: data.weekly.painReflection || "", hungerLevel: data.weekly.hungerLevel || 3, waterOunces: String(data.weekly.waterOunces ?? ""), totalSleepHours: String(data.weekly.sleepHours ?? ""), selfImage: data.weekly.selfImage || "", internalDialogue: data.weekly.internalDialogue || "", directionReflection: data.weekly.directionReflection || "",
        } : blankWeekly(today));
        setHistory((data.checkInHistory || []).map((item: { id: string; weekOf: string; averageWeight?: string | number | null; hungerLevel?: number | null; waterOunces?: number | null; sleepHours?: string | number | null; painLevel?: number | null }) => ({ id: item.id, weekOf: item.weekOf, averageWeight: item.averageWeight == null ? null : Number(item.averageWeight), hungerLevel: item.hungerLevel ?? null, waterOunces: item.waterOunces ?? null, sleepHours: item.sleepHours == null ? null : Number(item.sleepHours), painLevel: item.painLevel ?? null })));
        setGoals(data.goals?.length ? data.goals.map((goal: { id: string; horizon: Horizon; title: string; measurement?: string; targetDate?: string }) => ({ id: goal.id, horizon: goal.horizon, title: goal.title, measurement: goal.measurement || "", targetDate: goal.targetDate?.slice(0, 10) || "" })) : initialGoals());
        setBillingContext(data.billingContext || null);
        setLoadedClientId(clientId);
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : "Could not load onboarding"); }
      }
    }
    void loadOnboarding();
    return () => { active = false; };
  }, [checkInOnly, clientId, today]);

  const showBillingStep = useMemo(() => {
    if (checkInOnly || !template.billing?.enabled) return false;
    const resolved = resolveOnboardingProgramServices(
      template.billing,
      billingContext?.assignedProgram?.id,
    );
    return !resolved.skip;
  }, [checkInOnly, template.billing, billingContext?.assignedProgram?.id]);

  const visibleSteps = useMemo(() => {
    if (checkInOnly) return [{ id: 1, label: "Weekly check-in" }];
    const allowedSteps = optionalEnabled ? onboardingSteps : onboardingSteps.filter((item) => item.id !== 2);
    return showBillingStep
      ? [...allowedSteps, { id: 4, label: "Plan & payment" }]
      : allowedSteps;
  }, [checkInOnly, showBillingStep, optionalEnabled]);
  const activeStep = !optionalEnabled && step === 2 ? 0 : step;
  const currentStepIndex = Math.max(0, visibleSteps.findIndex((item) => item.id === activeStep));
  const progress = useMemo(() => `${((currentStepIndex + 1) / visibleSteps.length) * 100}%`, [currentStepIndex, visibleSteps.length]);
  const updateWeekly = <K extends keyof WeeklyState>(key: K, value: WeeklyState[K]) => setWeekly((current) => ({ ...current, [key]: value }));
  const updateGoal = (id: string, patch: Partial<GoalDraft>) => setGoals((current) => current.map((goal) => goal.id === id ? { ...goal, ...patch } : goal));
  const addGoal = (horizon: Horizon, title = "") => setGoals((current) => [...current, { id: `${horizon}-${Date.now()}`, horizon, title, measurement: "", targetDate: "" }]);
  const removeGoal = (id: string, horizon: Horizon) => setGoals((current) => current.filter((goal) => goal.id !== id || current.filter((item) => item.horizon === horizon).length === 1));

  const weeklyFromRecord = (record: Record<string, unknown>, weekOf: string): WeeklyState => ({
    weekOf, averageWeight: String(record.averageWeight ?? ""), weekReflection: String(record.weekReflection ?? ""), trainingWins: String(record.trainingWins ?? ""), lifeWins: String(record.lifeWins ?? ""), habitsSupported: String(record.habitsSupported ?? ""), habitsSuppressed: String(record.habitsSuppressed ?? ""), painLevel: Number(record.painLevel ?? 1), painReflection: String(record.painReflection ?? ""), hungerLevel: Number(record.hungerLevel ?? 3), waterOunces: String(record.waterOunces ?? ""), totalSleepHours: String(record.sleepHours ?? ""), selfImage: String(record.selfImage ?? ""), internalDialogue: String(record.internalDialogue ?? ""), directionReflection: String(record.directionReflection ?? ""),
  });

  async function loadWeek(weekOf: string) {
    updateWeekly("weekOf", weekOf); setError(""); setSuccess("");
    const response = await fetch(`/api/check-ins?clientId=${encodeURIComponent(clientId)}&weekOf=${encodeURIComponent(weekOf)}`);
    const data = await response.json();
    if (!response.ok) return setError(data.error || "Could not load weekly check-in");
    setWeekly(data.record ? weeklyFromRecord(data.record, weekOf) : blankWeekly(weekOf));
    setHistory((data.history || []).map((item: Record<string, unknown>) => ({ id: String(item.id), weekOf: String(item.weekOf), averageWeight: item.averageWeight == null ? null : Number(item.averageWeight), hungerLevel: item.hungerLevel == null ? null : Number(item.hungerLevel), waterOunces: item.waterOunces == null ? null : Number(item.waterOunces), sleepHours: item.sleepHours == null ? null : Number(item.sleepHours), painLevel: item.painLevel == null ? null : Number(item.painLevel) })));
  }

  async function saveWeekly() {
    setError(""); setSuccess("");
    if (!optionalEnabled) return;
    const complete = Object.entries(weekly).every(([key, value]) => key === "painReflection" || String(value).trim() !== "");
    if (!complete) return setError("Complete every weekly check-in question before saving this week.");
    setWeeklySaving(true);
    const response = await fetch("/api/check-ins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId, weekly: { ...weekly, averageWeight: Number(weekly.averageWeight), waterOunces: Number(weekly.waterOunces), totalSleepHours: Number(weekly.totalSleepHours) } }) });
    const data = await response.json(); setWeeklySaving(false);
    if (!response.ok) return setError(data.error || "Could not save weekly check-in");
    setSuccess(`Weekly check-in saved for ${selectedClient?.name}.`);
    await loadWeek(weekly.weekOf);
    setSuccess(`Weekly check-in saved for ${selectedClient?.name}.`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (checkInOnly || activeStep !== 3 || submitting.current || isComplete || !clientId || clientId !== loadedClientId) return;
    setError("");
    if (!canSubmit) return setError("Complete the agreement.");
    submitting.current = true;
    setSaving(true);
    try {
      const response = await fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        clientId,
        agreement: optionalEnabled ? agreement : { ...agreement, questions: undefined },
        goals: !optionalEnabled ? [] : goals.filter((goal) => goal.title.trim()).map((goal, sortOrder) => ({ horizon: goal.horizon, title: goal.title, measurement: goal.measurement, targetDate: goal.targetDate, sortOrder })),
      }) });
      const data = await response.json();
      if (!response.ok || data.ok !== true) {
        setError(data.error || "Could not save onboarding. Your changes are still here; please try again.");
        return;
      }
      setCompletedClientId(clientId);
      setEditingClientId("");
      if (showBillingStep) {
        setSuccess("Onboarding saved. Continue with plan setup below.");
        setStep(4);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setError("Could not confirm the save. Your changes are still here; please try again.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (!clients.length) return <div className="rounded-2xl border border-field-line bg-white p-6">Create or link a client before starting onboarding.</div>;

  function chooseClient(nextId: string) {
    if (nextId === clientId || submitting.current) return;
    setLoadedClientId("");
    setCompletedClientId("");
    setEditingClientId("");
    setAgreement(initialAgreement);
    setGoals(initialGoals());
    setWeekly(blankWeekly(today));
    setHistory([]);
    setBillingContext(null);
    setError("");
    setSuccess("");
    setClientId(nextId);
    setStep(checkInOnly ? 1 : 0);
  }

  const clientPicker = (
    <>
      <label htmlFor="onboarding-client" className="text-sm font-bold text-field-support-ink">Athlete</label>
      <select id="onboarding-client" value={clientId} onChange={(event) => chooseClient(event.target.value)} className="mt-1 block w-full max-w-sm rounded-lg border border-field-stone bg-white px-3 py-2 font-bold">
        {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
      </select>
    </>
  );

  if (isComplete) {
    const nextHref = lockedClient ? "/dashboard" : `/clients/${encodeURIComponent(clientId)}`;
    return (
      <section aria-labelledby="onboarding-saved" className="mx-auto max-w-3xl rounded-2xl border border-field-line bg-white p-5 text-field-forest sm:p-6">
        <h2 ref={confirmation} tabIndex={-1} id="onboarding-saved" className="text-2xl font-black">Onboarding saved</h2>
        <p className="mt-2 text-sm text-field-muted">
          {lockedClient ? "Your onboarding agreement is saved." : `The onboarding agreement for ${selectedClient?.name} is saved.`}
        </p>
        {!lockedClient && <div className="mt-4">{clientPicker}</div>}
        <div className="mt-5 flex flex-wrap gap-3">
          {showBillingStep && <button type="button" onClick={() => { setSuccess(""); setStep(4); }} className="rounded-lg bg-field-forest px-5 py-2.5 font-black text-white">Continue to plan</button>}
          <Link href={nextHref} className={showBillingStep ? "rounded-lg border border-field-stone px-4 py-2.5 font-bold text-field-forest" : "rounded-lg bg-field-forest px-5 py-2.5 font-black text-white"}>
            {lockedClient ? "Go to dashboard" : "View client"}
          </Link>
          <button type="button" onClick={() => { setSuccess(""); setEditingClientId(clientId); setStep(0); }} className="rounded-lg border border-field-stone px-4 py-2.5 font-bold text-field-forest">
            Edit onboarding
          </button>
          {!lockedClient && <Link href="/clients" className="px-3 py-2.5 font-bold underline">All clients</Link>}
        </div>
      </section>
    );
  }

  return <form onSubmit={submit} aria-busy={saving || undefined} className="trainer-onboarding-form mx-auto max-w-5xl">
    <fieldset disabled={saving} className="m-0 min-w-0 border-0 p-0">
    <div className="mb-5 rounded-2xl border border-field-line bg-white p-4 text-field-forest md:flex md:items-center md:justify-between">
      <div>{lockedClient ? <><p className="text-sm font-bold text-field-support-ink">Athlete</p><strong className="mt-1 block text-lg">{selectedClient?.name}</strong></> : clientPicker}</div>
      <p className="mt-3 text-sm text-field-muted md:mt-0">Nothing is saved until you submit.</p>
    </div>

    {!optionalEnabled && <div className="mb-5 rounded-2xl border border-field-line bg-white p-4 text-sm text-field-forest">
      <p>Optional coaching data is off. {checkInOnly ? "New wellness check-ins are unavailable." : "The agreement can be completed without personal goals or optional questions."}</p>
      {isAthlete ? <Link href="/profile#privacy" className="mt-1 inline-block font-bold underline">Open privacy settings</Link> : <p>Only the athlete can change this preference, under You → Privacy.</p>}
      {checkInOnly && <CheckInTrends records={history} />}
    </div>}

    {!checkInOnly && <div className="mb-7">
      <div className="mb-3 flex justify-between gap-2 text-xs font-bold uppercase tracking-wide">{visibleSteps.map((item, index) => <button key={item.id} type="button" onClick={() => setStep(item.id)} className={item.id === activeStep ? "text-field-forest" : "opacity-60"}>{index + 1}. {item.label}</button>)}</div>
      <div className="h-2 overflow-hidden rounded-full bg-field-line"><div className="h-full rounded-full bg-field-forest transition-all" style={{ width: progress }} /></div>
    </div>}

    {activeStep === 0 && <div className="space-y-5">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">Coach–Athlete Expectations</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Start with a clear agreement.</h1><p className="mt-2 max-w-3xl opacity-75">This is a working relationship. These commitments define how both people communicate, follow through and handle the first week, month and year.</p></header>
      <div className="onboarding-agreement-grid grid gap-5">
        <section className="rounded-2xl bg-field-forest p-6 text-white"><p className="text-sm font-black uppercase tracking-wide text-field-stone">The coach commits to</p><ul className="mt-4 space-y-3 text-base text-white/85">{template.coachCommitments.map((commitment) => <li key={commitment}>{commitment}</li>)}</ul></section>
        <fieldset className="rounded-2xl border border-field-stone bg-white p-6 text-field-forest"><legend className="px-2 text-sm font-black uppercase tracking-wide text-field-forest">The athlete commits to</legend><div className="space-y-3">{[
          ...template.athleteCommitments.map((item) => [
            item.key,
            item.key === "checkInScheduleAcknowledged"
              ? "I understand how weekly check-ins work if I choose to share optional coaching data."
              : item.key === "photoConsistencyAcknowledged"
                ? "If I choose to share progress photos, I understand how to keep them consistent. Sharing is not required by this agreement."
                : item.label,
          ]),
        ].map(([key, label]) => <label key={key} className="flex cursor-pointer gap-3 rounded-xl border border-field-line p-3 hover:bg-field-mist"><input type="checkbox" checked={agreement[key as keyof AgreementState] as boolean} onChange={(event) => setAgreement((current) => ({ ...current, [key]: event.target.checked }))} className="mt-1 size-5 accent-field-forest" /><span>{label}</span></label>)}</div></fieldset>
      </div>
      <div className="onboarding-two-column grid gap-4 rounded-2xl border border-field-line bg-white p-5 text-field-forest"><label className="font-bold">Type your name to acknowledge<input value={agreement.acknowledgedName} onChange={(event) => setAgreement((current) => ({ ...current, acknowledgedName: event.target.value }))} className={answerClass} placeholder="Athlete name" required /></label>{optionalEnabled && <label className="font-bold">Questions or anything unclear<textarea value={agreement.questions} onChange={(event) => setAgreement((current) => ({ ...current, questions: event.target.value }))} className={answerClass} rows={3} placeholder="Leave blank if everything is clear." /></label>}</div>
    </div>}

    {activeStep === 1 && optionalEnabled && <div className={checkInOnly ? "client-stagger space-y-5" : "space-y-5"}>
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">Subjective Introspective Log</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Week of {new Date(`${weekly.weekOf}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}</h1><p className="mt-2 max-w-3xl opacity-75">Stress is stress. This gives the coach enough context to match training, nutrition and habits to the capacity you actually have this week.</p></header>
      <CheckInTrends records={history} />
      <section className="grid gap-5 rounded-2xl bg-field-forest p-6 text-white md:grid-cols-[220px_1fr] md:items-center"><div className={`grid aspect-square place-items-center rounded-full border-8 ${breath.complete ? "border-field-stone" : "border-white/20"}`}><div className="text-center"><strong className="block text-3xl">{breath.remaining || "—"}</strong><span className="text-sm text-white/70">{breath.phase}{breath.round ? ` · ${breath.round}/2` : ""}</span></div></div><div><h2 className="text-2xl font-black">Take two breathing rounds first.</h2><p className="mt-2 text-white/70">Inhale for 4 seconds. Exhale calmly for 8 seconds. Then reflect on the week.</p><button type="button" onClick={() => setBreath({ running: true, complete: false, round: 1, phase: "Inhale", remaining: 4 })} disabled={breath.running} className="mt-5 rounded-lg bg-field-mist px-4 py-2 font-black text-field-forest disabled:opacity-50">{breath.complete ? "Repeat breathing reset" : breath.running ? "Breathing…" : "Start breathing reset"}</button></div></section>
      <label className="block rounded-2xl border border-field-line bg-white p-5 font-bold text-field-forest">Check-in week<input type="date" value={weekly.weekOf} onChange={(event) => void loadWeek(event.target.value)} className="ml-3 rounded-lg border border-field-stone px-3 py-2 text-field-forest" /><span className="ml-3 text-sm font-normal text-field-muted">Selecting a saved week loads that record.</span></label>
      <Question number="1" title={prompt("averageWeight", "Average weight for the week").title} hint={prompt("averageWeight", "").hint}><label className="flex items-center gap-3"><input required type="number" min="0" max="1500" step="0.1" value={weekly.averageWeight} onChange={(event) => updateWeekly("averageWeight", event.target.value)} className={answerClass} /><span className="mt-2 font-bold">lb</span></label></Question>
      <Question number="2" title={prompt("weekReflection", "How did this week go for you?").title} hint={prompt("weekReflection", "").hint}><textarea required rows={5} className={answerClass} value={weekly.weekReflection} onChange={(event) => updateWeekly("weekReflection", event.target.value)} /></Question>
      <div className="grid gap-5 md:grid-cols-2"><Question number="3A" title={prompt("trainingWins", "Biggest training win").title} hint={prompt("trainingWins", "").hint}><textarea required rows={4} className={answerClass} value={weekly.trainingWins} onChange={(event) => updateWeekly("trainingWins", event.target.value)} /></Question><Question number="3B" title={prompt("lifeWins", "Biggest life win").title} hint={prompt("lifeWins", "").hint}><textarea required rows={4} className={answerClass} value={weekly.lifeWins} onChange={(event) => updateWeekly("lifeWins", event.target.value)} /></Question></div>
      <div className="grid gap-5 md:grid-cols-2"><Question number="4" title={prompt("habitsSupported", "What habits did you support?").title} hint={prompt("habitsSupported", "").hint}><textarea required rows={4} className={answerClass} value={weekly.habitsSupported} onChange={(event) => updateWeekly("habitsSupported", event.target.value)} /></Question><Question number="5" title={prompt("habitsSuppressed", "What habits did you suppress?").title} hint={prompt("habitsSuppressed", "").hint}><textarea required rows={4} className={answerClass} value={weekly.habitsSuppressed} onChange={(event) => updateWeekly("habitsSuppressed", event.target.value)} /></Question></div>
      <Question number="6" title={prompt("painLevel", "How has your relationship with pain been this week?").title} hint={prompt("painLevel", "").hint}><div className="flex items-center gap-4"><span className="font-black text-field-forest">{weekly.painLevel}/10</span><input type="range" min="1" max="10" value={weekly.painLevel} onChange={(event) => updateWeekly("painLevel", Number(event.target.value))} className="w-full accent-field-forest" /></div><textarea rows={3} className={answerClass} value={weekly.painReflection} onChange={(event) => updateWeekly("painReflection", event.target.value)} placeholder="Where, when and how did it affect you?" /></Question>
      <Question number="7" title={prompt("hungerLevel", "How are your hunger levels?").title} hint={prompt("hungerLevel", "").hint}><div className="grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" onClick={() => updateWeekly("hungerLevel", value)} className={`rounded-xl border py-3 font-black ${weekly.hungerLevel === value ? "border-field-forest bg-field-surface-muted text-field-forest" : "border-field-line bg-white"}`}>{value}</button>)}</div></Question>
      <div className="grid gap-5 md:grid-cols-2"><Question number="8" title={prompt("waterOunces", "Average water per day").title} hint={prompt("waterOunces", "").hint}><label className="flex items-center gap-3"><input required type="number" min="0" max="500" value={weekly.waterOunces} onChange={(event) => updateWeekly("waterOunces", event.target.value)} className={answerClass} /><span className="mt-2 font-bold">oz</span></label></Question><Question number="9" title={prompt("totalSleepHours", "Total sleep this week").title} hint={prompt("totalSleepHours", "").hint}><label className="flex items-center gap-3"><input required type="number" min="0" max="168" step="0.5" value={weekly.totalSleepHours} onChange={(event) => updateWeekly("totalSleepHours", event.target.value)} className={answerClass} /><span className="mt-2 font-bold">hours</span></label></Question></div>
      <Question number="10" title={prompt("selfImage", "How do you feel about yourself?").title} hint={prompt("selfImage", "").hint}><textarea required rows={4} className={answerClass} value={weekly.selfImage} onChange={(event) => updateWeekly("selfImage", event.target.value)} placeholder="My self-image this week…" /><textarea required rows={4} className={answerClass} value={weekly.internalDialogue} onChange={(event) => updateWeekly("internalDialogue", event.target.value)} placeholder="Common thoughts or conversations in my internal dialogue…" /></Question>
      <Question number="11" title={prompt("directionReflection", "Do you feel you are moving in the direction you want to be?").title} hint={prompt("directionReflection", "").hint}><textarea required rows={4} className={answerClass} value={weekly.directionReflection} onChange={(event) => updateWeekly("directionReflection", event.target.value)} /></Question>
      <div className="flex justify-end rounded-2xl border border-field-stone bg-field-surface-muted p-4"><button type="button" onClick={() => void saveWeekly()} disabled={weeklySaving} className="rounded-lg bg-field-forest px-5 py-3 font-black text-white disabled:opacity-50">{weeklySaving ? "Saving week…" : "Save weekly check-in"}</button></div>
    </div>}

    {activeStep === 2 && optionalEnabled && <div className="space-y-6">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">Athlete Goals</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Work backward from the life you want.</h1><p className="mt-2 max-w-3xl opacity-75">Define the long-term direction first, choose the next focus, then commit to the least-resistant measurable win for the first 28 days.</p></header>
      {(["LONG_TERM", "MEDIUM_TERM", "FIRST_28_DAYS"] as Horizon[]).map((horizon) => <section key={horizon} className="onboarding-goal-section rounded-2xl border border-field-line bg-white p-4 text-field-forest"><div className="onboarding-goal-header"><div className="min-w-0"><p className="text-sm font-black uppercase tracking-wide text-field-forest">{goalMeta[horizon].timing}</p><h2 className="mt-1 text-2xl font-black">{goalMeta[horizon].title}</h2><p className="mt-1 text-field-muted">{goalMeta[horizon].prompt}</p></div><button type="button" onClick={() => addGoal(horizon)} className="onboarding-add-goal rounded-lg border border-field-stone px-3 py-2 font-bold text-field-forest">Add another goal</button></div><div className="mt-4 flex flex-wrap gap-2">{goalSuggestions[horizon].map((suggestion) => <button key={suggestion} type="button" onClick={() => addGoal(horizon, suggestion)} className="rounded-full bg-field-surface-muted px-3 py-2 text-sm font-bold text-field-forest">Use: {suggestion}</button>)}</div><div className="mt-5 space-y-4">{goals.filter((goal) => goal.horizon === horizon).map((goal, index) => <div key={goal.id} className="onboarding-goal-row grid gap-3 rounded-xl border border-field-line p-3"><label className="text-sm font-bold">Goal<input required value={goal.title} onChange={(event) => updateGoal(goal.id, { title: event.target.value })} className={answerClass} placeholder={index === 0 ? "Name the outcome" : "Another outcome"} /></label><label className="text-sm font-bold">How will we measure it?<input value={goal.measurement} onChange={(event) => updateGoal(goal.id, { measurement: event.target.value })} className={answerClass} placeholder="Number, behavior or milestone" /></label><label className="text-sm font-bold">Target date<input type="date" value={goal.targetDate} onChange={(event) => updateGoal(goal.id, { targetDate: event.target.value })} className={answerClass} /></label><button type="button" onClick={() => removeGoal(goal.id, horizon)} className="onboarding-remove-goal self-end justify-self-end rounded-lg px-3 py-3 text-sm font-bold text-red-700">Remove</button></div>)}</div></section>)}
    </div>}

    {activeStep === 3 && <div className="space-y-5">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-field-muted">Review</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Make the plan real.</h1><p className="mt-2 opacity-75">Review the agreement and goals before saving them to {selectedClient?.name}’s onboarding record.</p></header>
      {optionalEnabled && <section className="onboarding-review-grid grid gap-4">{(["FIRST_28_DAYS", "MEDIUM_TERM", "LONG_TERM"] as Horizon[]).map((horizon) => <article key={horizon} className="rounded-2xl border border-field-line bg-white p-5 text-field-forest"><p className="text-sm font-black uppercase tracking-wide text-field-forest">{goalMeta[horizon].title}</p><ul className="mt-3 space-y-2">{goals.filter((goal) => goal.horizon === horizon && goal.title.trim()).map((goal) => <li key={goal.id} className="font-bold">{goal.title}{goal.measurement && <span className="block text-sm font-normal text-field-muted">{goal.measurement}</span>}</li>)}</ul><button type="button" onClick={() => setStep(2)} className="mt-4 text-sm font-bold text-field-forest">Edit goals</button></article>)}</section>}
      <section className="rounded-2xl border border-field-line bg-white p-5 text-field-forest"><div className="flex items-center justify-between"><div><p className="text-sm font-black uppercase tracking-wide text-field-forest">Agreement</p><h2 className="text-xl font-black">Acknowledged by {agreement.acknowledgedName || "—"}</h2></div><button type="button" onClick={() => setStep(0)} className="text-sm font-bold text-field-forest">Edit agreement</button></div></section>
      {!canSubmit && <p className="rounded-xl bg-[#F3ECE0] p-4 text-sm font-bold text-[#785723]">Some required answers or commitments are still missing. Use the edit links above, then return here.</p>}
    </div>}

    {activeStep === 4 && showBillingStep && (
      <OnboardingBillingStep
        clientId={clientId}
        clientName={selectedClient?.name || "Athlete"}
        config={template.billing}
        services={services}
        billingContext={billingContext}
        stripeConfigured={stripeConfigured}
        allowPaymentSimulation={allowPaymentSimulation}
        stripePublishableKey={stripePublishableKey}
        stripeMode={stripeMode}
      />
    )}

    {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 font-bold text-red-800">{error}</p>}
    {success && <p role="status" className="mt-6 rounded-xl bg-field-surface-muted p-4 font-bold text-field-forest">{success}</p>}
    {!checkInOnly && <footer className={`${lockedClient ? "rounded-2xl border border-field-line bg-white px-4" : "border-t border-field-line bg-field-mist"} mt-8 flex items-center justify-between gap-3 py-3.5 backdrop-blur`}><button type="button" disabled={currentStepIndex === 0} onClick={() => setStep(visibleSteps[Math.max(0, currentStepIndex - 1)].id)} className="rounded-lg border border-field-stone bg-white px-4 py-2.5 font-bold text-field-forest disabled:opacity-30">Back</button>{activeStep === 3 ? <button key="submit-onboarding" type="submit" disabled={saving || clientId !== loadedClientId || !canSubmit} className="rounded-lg bg-field-forest px-5 py-2.5 font-black text-white disabled:opacity-40">{saving ? "Saving…" : showBillingStep ? "Save & continue to plan" : "Submit onboarding"}</button> : currentStepIndex < visibleSteps.length - 1 ? <button key="continue-onboarding" type="button" onClick={(event) => { event.preventDefault(); setStep(visibleSteps[currentStepIndex + 1].id); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-lg bg-field-forest px-5 py-2.5 font-black text-white">Continue</button> : <Link href="/dashboard" className="rounded-lg bg-field-forest px-5 py-2.5 font-black text-white">Go to dashboard</Link>}</footer>}
    </fieldset>
  </form>;
}
