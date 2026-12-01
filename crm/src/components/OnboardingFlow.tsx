"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type ClientOption = { id: string; name: string };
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

const steps = ["Expectations", "Weekly check-in", "Athlete goals", "Review"];
const answerClass = "mt-2 w-full rounded-xl border border-[#b8cbb3] bg-[#f4fff0] px-4 py-3 text-base text-[#25613a] placeholder:text-[#72907a]";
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

function blankWeekly(today: string): WeeklyState {
  return { weekOf: today, weekReflection: "", trainingWins: "", lifeWins: "", habitsSupported: "", habitsSuppressed: "", painLevel: 1, painReflection: "", hungerLevel: 3, waterOunces: "", totalSleepHours: "", selfImage: "", internalDialogue: "", directionReflection: "" };
}

function Question({ number, title, hint, children }: { number: string; title: string; hint?: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><div className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#e5f5d9] text-sm font-black text-[#315f20]">{number}</span><div><h3 className="font-black">{title}</h3>{hint && <p className="mt-1 text-sm text-[#667269]">{hint}</p>}</div></div><div className="mt-4">{children}</div></section>;
}

export function OnboardingFlow({ clients, today, lockedClient = false }: { clients: ClientOption[]; today: string; lockedClient?: boolean }) {
  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const [step, setStep] = useState(0);
  const [agreement, setAgreement] = useState<AgreementState>(initialAgreement);
  const [weekly, setWeekly] = useState<WeeklyState>(() => blankWeekly(today));
  const [goals, setGoals] = useState<GoalDraft[]>(initialGoals);
  const [breath, setBreath] = useState({ running: false, complete: false, round: 0, phase: "Ready", remaining: 0 });
  const [loadedClient, setLoadedClient] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedClient = clients.find((client) => client.id === clientId);
  const allAgreementChecks = agreement.communicationAcknowledged && agreement.checkInScheduleAcknowledged && agreement.photoConsistencyAcknowledged && agreement.officeHoursAcknowledged && agreement.replyStructureAcknowledged;
  const canSubmit = allAgreementChecks && agreement.acknowledgedName.trim().length >= 2 && Object.entries(weekly).every(([key, value]) => ["painReflection"].includes(key) || String(value).trim() !== "") && (["LONG_TERM", "MEDIUM_TERM", "FIRST_28_DAYS"] as Horizon[]).every((horizon) => goals.some((goal) => goal.horizon === horizon && goal.title.trim()));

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
      setLoadedClient(""); setError(""); setSuccess("");
      const draft = window.localStorage.getItem(`trainer-onboarding:${clientId}`);
      if (draft) {
        try {
          const parsed = JSON.parse(draft) as { agreement: AgreementState; weekly: WeeklyState; goals: GoalDraft[] };
          if (active) { setAgreement(parsed.agreement); setWeekly(parsed.weekly); setGoals(parsed.goals); setLoadedClient(clientId); }
          return;
        } catch { window.localStorage.removeItem(`trainer-onboarding:${clientId}`); }
      }
      try {
        const response = await fetch(`/api/onboarding?clientId=${encodeURIComponent(clientId)}`);
        if (!response.ok) throw new Error("Could not load onboarding");
        const data = await response.json();
        if (!active) return;
        setAgreement(data.agreement ? {
          communicationAcknowledged: data.agreement.communicationAcknowledged,
          checkInScheduleAcknowledged: data.agreement.checkInScheduleAcknowledged,
          photoConsistencyAcknowledged: data.agreement.photoConsistencyAcknowledged,
          officeHoursAcknowledged: data.agreement.officeHoursAcknowledged,
          replyStructureAcknowledged: data.agreement.replyStructureAcknowledged,
          acknowledgedName: data.agreement.acknowledgedName,
          questions: data.agreement.questions || "",
        } : initialAgreement);
        setWeekly(data.weekly ? {
          weekOf: data.weekly.weekOf.slice(0, 10), weekReflection: data.weekly.weekReflection || "", trainingWins: data.weekly.trainingWins || "", lifeWins: data.weekly.lifeWins || "", habitsSupported: data.weekly.habitsSupported || "", habitsSuppressed: data.weekly.habitsSuppressed || "", painLevel: data.weekly.painLevel || 1, painReflection: data.weekly.painReflection || "", hungerLevel: data.weekly.hungerLevel || 3, waterOunces: String(data.weekly.waterOunces ?? ""), totalSleepHours: String(data.weekly.sleepHours ?? ""), selfImage: data.weekly.selfImage || "", internalDialogue: data.weekly.internalDialogue || "", directionReflection: data.weekly.directionReflection || "",
        } : blankWeekly(today));
        setGoals(data.goals?.length ? data.goals.map((goal: { id: string; horizon: Horizon; title: string; measurement?: string; targetDate?: string }) => ({ id: goal.id, horizon: goal.horizon, title: goal.title, measurement: goal.measurement || "", targetDate: goal.targetDate?.slice(0, 10) || "" })) : initialGoals());
        setLoadedClient(clientId);
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : "Could not load onboarding"); setLoadedClient(clientId); }
      }
    }
    void loadOnboarding();
    return () => { active = false; };
  }, [clientId, today]);

  useEffect(() => {
    if (!clientId || loadedClient !== clientId || success) return;
    const timer = window.setTimeout(() => window.localStorage.setItem(`trainer-onboarding:${clientId}`, JSON.stringify({ agreement, weekly, goals })), 300);
    return () => window.clearTimeout(timer);
  }, [agreement, clientId, goals, loadedClient, success, weekly]);

  const progress = useMemo(() => `${((step + 1) / steps.length) * 100}%`, [step]);
  const updateWeekly = <K extends keyof WeeklyState>(key: K, value: WeeklyState[K]) => setWeekly((current) => ({ ...current, [key]: value }));
  const updateGoal = (id: string, patch: Partial<GoalDraft>) => setGoals((current) => current.map((goal) => goal.id === id ? { ...goal, ...patch } : goal));
  const addGoal = (horizon: Horizon, title = "") => setGoals((current) => [...current, { id: `${horizon}-${Date.now()}`, horizon, title, measurement: "", targetDate: "" }]);
  const removeGoal = (id: string, horizon: Horizon) => setGoals((current) => current.filter((goal) => goal.id !== id || current.filter((item) => item.horizon === horizon).length === 1));

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (!canSubmit) return setError("Complete the agreement, weekly answers and at least one goal in each time frame.");
    setSaving(true);
    const response = await fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      clientId,
      agreement,
      weekly: { ...weekly, waterOunces: Number(weekly.waterOunces), totalSleepHours: Number(weekly.totalSleepHours) },
      goals: goals.filter((goal) => goal.title.trim()).map((goal, sortOrder) => ({ horizon: goal.horizon, title: goal.title, measurement: goal.measurement, targetDate: goal.targetDate, sortOrder })),
    }) });
    const data = await response.json(); setSaving(false);
    if (!response.ok) return setError(data.error || "Could not submit onboarding");
    window.localStorage.removeItem(`trainer-onboarding:${clientId}`);
    setSuccess(`Onboarding saved for ${selectedClient?.name}.`);
  }

  if (!clients.length) return <div className="rounded-2xl border border-[#dce4dc] bg-white p-6">Create or link a client before starting onboarding.</div>;

  return <form onSubmit={submit} className="mx-auto max-w-5xl">
    <div className="mb-6 rounded-2xl border border-[#dce4dc] bg-white p-4 md:flex md:items-center md:justify-between">
      <div>{lockedClient ? <><p className="text-sm font-bold text-[#5b665e]">Athlete</p><strong className="mt-1 block text-lg">{selectedClient?.name}</strong></> : <><label htmlFor="onboarding-client" className="text-sm font-bold text-[#5b665e]">Athlete</label><select id="onboarding-client" value={clientId} onChange={(event) => { setClientId(event.target.value); setStep(0); }} className="mt-1 block min-w-64 rounded-lg border border-[#ccd6cd] bg-white px-3 py-2 font-bold">{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></>}</div>
      <p className="mt-3 text-sm text-[#667269] md:mt-0">Drafts save automatically on this device.</p>
    </div>

    <div className="mb-7">
      <div className="mb-3 flex justify-between gap-2 text-xs font-bold uppercase tracking-wide text-[#667269]">{steps.map((label, index) => <button key={label} type="button" onClick={() => setStep(index)} className={index === step ? "text-[#315f20]" : "text-[#879189]"}>{index + 1}. {label}</button>)}</div>
      <div className="h-2 overflow-hidden rounded-full bg-[#dfe7df]"><div className="h-full rounded-full bg-[#78a85a] transition-all" style={{ width: progress }} /></div>
    </div>

    {step === 0 && <div className="space-y-5">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-[#5b8c3a]">Coach–Athlete Expectations</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Start with a clear agreement.</h1><p className="mt-2 max-w-3xl text-[#667269]">This is a working relationship. These commitments define how both people communicate, follow through and handle the first week, month and year.</p></header>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl bg-[#142019] p-6 text-white"><p className="text-sm font-black uppercase tracking-wide text-[#bfe99f]">The coach commits to</p><ul className="mt-4 space-y-3 text-base text-white/85"><li>Coach, educate and stay one step ahead.</li><li>Provide a clear roadmap, consistent value and honest referrals when another expert is needed.</li><li>Respond during office hours: <strong className="text-white">9 AM–6 PM</strong>, within the next 24-hour working cycle.</li><li>Set clear expectations, communicate on time and pursue results.</li><li>Review Sunday check-ins and provide feedback Monday morning.</li></ul></section>
        <fieldset className="rounded-2xl border border-[#cbd8c8] bg-white p-6"><legend className="px-2 text-sm font-black uppercase tracking-wide text-[#315f20]">The athlete commits to</legend><div className="space-y-3">{[
          ["communicationAcknowledged", "I will communicate through high days and low days so we can work as a team."],
          ["checkInScheduleAcknowledged", "I understand structured check-ins are due by end of day Sunday; feedback follows Monday morning."],
          ["photoConsistencyAcknowledged", "If I send progress photos, I will use the same format so we have a useful baseline."],
          ["officeHoursAcknowledged", "I understand office hours are 9 AM–6 PM and messages outside them are answered in the next working cycle."],
          ["replyStructureAcknowledged", "I will use the agreed reply structure so questions and answers stay clear."],
        ].map(([key, label]) => <label key={key} className="flex cursor-pointer gap-3 rounded-xl border border-[#dce4dc] p-3 hover:bg-[#f5faf2]"><input type="checkbox" checked={agreement[key as keyof AgreementState] as boolean} onChange={(event) => setAgreement((current) => ({ ...current, [key]: event.target.checked }))} className="mt-1 size-5 accent-[#5b8c3a]" /><span>{label}</span></label>)}</div></fieldset>
      </div>
      <div className="grid gap-4 rounded-2xl border border-[#dce4dc] bg-white p-5 md:grid-cols-2"><label className="font-bold">Type your name to acknowledge<input value={agreement.acknowledgedName} onChange={(event) => setAgreement((current) => ({ ...current, acknowledgedName: event.target.value }))} className={answerClass} placeholder="Athlete name" required /></label><label className="font-bold">Questions or anything unclear<textarea value={agreement.questions} onChange={(event) => setAgreement((current) => ({ ...current, questions: event.target.value }))} className={answerClass} rows={3} placeholder="Leave blank if everything is clear." /></label></div>
    </div>}

    {step === 1 && <div className="space-y-5">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-[#5b8c3a]">Subjective Introspective Log</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Week of {new Date(`${weekly.weekOf}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}</h1><p className="mt-2 max-w-3xl text-[#667269]">Stress is stress. This gives the coach enough context to match training, nutrition and habits to the capacity you actually have this week.</p></header>
      <section className="grid gap-5 rounded-2xl bg-[#142019] p-6 text-white md:grid-cols-[220px_1fr] md:items-center"><div className={`grid aspect-square place-items-center rounded-full border-8 ${breath.complete ? "border-[#bfe99f]" : "border-white/20"}`}><div className="text-center"><strong className="block text-3xl">{breath.remaining || "—"}</strong><span className="text-sm text-white/70">{breath.phase}{breath.round ? ` · ${breath.round}/2` : ""}</span></div></div><div><h2 className="text-2xl font-black">Take two breathing rounds first.</h2><p className="mt-2 text-white/70">Inhale for 4 seconds. Exhale calmly for 8 seconds. Then reflect on the week.</p><button type="button" onClick={() => setBreath({ running: true, complete: false, round: 1, phase: "Inhale", remaining: 4 })} disabled={breath.running} className="mt-5 rounded-lg bg-[#c9efad] px-4 py-2 font-black text-[#132018] disabled:opacity-50">{breath.complete ? "Repeat breathing reset" : breath.running ? "Breathing…" : "Start breathing reset"}</button></div></section>
      <label className="block rounded-2xl border border-[#dce4dc] bg-white p-5 font-bold">Update date<input type="date" value={weekly.weekOf} onChange={(event) => updateWeekly("weekOf", event.target.value)} className="ml-3 rounded-lg border border-[#ccd6cd] px-3 py-2 text-[#25613a]" /></label>
      <Question number="1" title="How did this week go for you?" hint="Reflect on work, family, training and anything else affecting your capacity."><textarea required rows={5} className={answerClass} value={weekly.weekReflection} onChange={(event) => updateWeekly("weekReflection", event.target.value)} /></Question>
      <div className="grid gap-5 md:grid-cols-2"><Question number="2A" title="Biggest training win"><textarea required rows={4} className={answerClass} value={weekly.trainingWins} onChange={(event) => updateWeekly("trainingWins", event.target.value)} /></Question><Question number="2B" title="Biggest life win"><textarea required rows={4} className={answerClass} value={weekly.lifeWins} onChange={(event) => updateWeekly("lifeWins", event.target.value)} /></Question></div>
      <div className="grid gap-5 md:grid-cols-2"><Question number="3" title="What habits did you support?"><textarea required rows={4} className={answerClass} value={weekly.habitsSupported} onChange={(event) => updateWeekly("habitsSupported", event.target.value)} /></Question><Question number="4" title="What habits did you suppress?"><textarea required rows={4} className={answerClass} value={weekly.habitsSuppressed} onChange={(event) => updateWeekly("habitsSuppressed", event.target.value)} /></Question></div>
      <Question number="5" title="How has your relationship with pain been this week?" hint="Pain means irritation with a negative emotional response, during or after movement—especially when it lingers."><div className="flex items-center gap-4"><span className="font-black text-[#315f20]">{weekly.painLevel}/10</span><input type="range" min="1" max="10" value={weekly.painLevel} onChange={(event) => updateWeekly("painLevel", Number(event.target.value))} className="w-full accent-[#5b8c3a]" /></div><textarea rows={3} className={answerClass} value={weekly.painReflection} onChange={(event) => updateWeekly("painReflection", event.target.value)} placeholder="Where, when and how did it affect you?" /></Question>
      <Question number="6" title="How are your hunger levels?" hint="1 = starving · 5 = completely satisfied"><div className="grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" onClick={() => updateWeekly("hungerLevel", value)} className={`rounded-xl border py-3 font-black ${weekly.hungerLevel === value ? "border-[#5b8c3a] bg-[#e5f5d9] text-[#315f20]" : "border-[#dce4dc] bg-white"}`}>{value}</button>)}</div></Question>
      <div className="grid gap-5 md:grid-cols-2"><Question number="7" title="Average water per day"><label className="flex items-center gap-3"><input required type="number" min="0" max="500" value={weekly.waterOunces} onChange={(event) => updateWeekly("waterOunces", event.target.value)} className={answerClass} /><span className="mt-2 font-bold">oz</span></label></Question><Question number="8" title="Total sleep this week"><label className="flex items-center gap-3"><input required type="number" min="0" max="168" step="0.5" value={weekly.totalSleepHours} onChange={(event) => updateWeekly("totalSleepHours", event.target.value)} className={answerClass} /><span className="mt-2 font-bold">hours</span></label></Question></div>
      <Question number="9" title="How do you feel about yourself?" hint="Describe your self-image and emotional state without judging or justifying it."><textarea required rows={4} className={answerClass} value={weekly.selfImage} onChange={(event) => updateWeekly("selfImage", event.target.value)} placeholder="My self-image this week…" /><textarea required rows={4} className={answerClass} value={weekly.internalDialogue} onChange={(event) => updateWeekly("internalDialogue", event.target.value)} placeholder="Common thoughts or conversations in my internal dialogue…" /></Question>
      <Question number="10" title="Do you feel you are moving in the direction you want to be?"><textarea required rows={4} className={answerClass} value={weekly.directionReflection} onChange={(event) => updateWeekly("directionReflection", event.target.value)} /></Question>
    </div>}

    {step === 2 && <div className="space-y-6">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-[#5b8c3a]">Athlete Goals</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Work backward from the life you want.</h1><p className="mt-2 max-w-3xl text-[#667269]">Define the long-term direction first, choose the next focus, then commit to the least-resistant measurable win for the first 28 days.</p></header>
      {(["LONG_TERM", "MEDIUM_TERM", "FIRST_28_DAYS"] as Horizon[]).map((horizon) => <section key={horizon} className="rounded-2xl border border-[#dce4dc] bg-white p-5 md:p-6"><div className="md:flex md:items-start md:justify-between"><div><p className="text-sm font-black uppercase tracking-wide text-[#5b8c3a]">{goalMeta[horizon].timing}</p><h2 className="mt-1 text-2xl font-black">{goalMeta[horizon].title}</h2><p className="mt-1 text-[#667269]">{goalMeta[horizon].prompt}</p></div><button type="button" onClick={() => addGoal(horizon)} className="mt-3 rounded-lg border border-[#9bb68c] px-3 py-2 font-bold text-[#315f20] md:mt-0">Add another goal</button></div><div className="mt-4 flex flex-wrap gap-2">{goalSuggestions[horizon].map((suggestion) => <button key={suggestion} type="button" onClick={() => addGoal(horizon, suggestion)} className="rounded-full bg-[#edf6e8] px-3 py-2 text-sm font-bold text-[#426b2e]">Use: {suggestion}</button>)}</div><div className="mt-5 space-y-4">{goals.filter((goal) => goal.horizon === horizon).map((goal, index) => <div key={goal.id} className="grid gap-3 rounded-xl border border-[#dce4dc] p-4 md:grid-cols-[1.4fr_1fr_180px_auto]"><label className="text-sm font-bold">Goal<input required value={goal.title} onChange={(event) => updateGoal(goal.id, { title: event.target.value })} className={answerClass} placeholder={index === 0 ? "Name the outcome" : "Another outcome"} /></label><label className="text-sm font-bold">How will we measure it?<input value={goal.measurement} onChange={(event) => updateGoal(goal.id, { measurement: event.target.value })} className={answerClass} placeholder="Number, behavior or milestone" /></label><label className="text-sm font-bold">Target date<input type="date" value={goal.targetDate} onChange={(event) => updateGoal(goal.id, { targetDate: event.target.value })} className={answerClass} /></label><button type="button" onClick={() => removeGoal(goal.id, horizon)} className="self-end rounded-lg px-3 py-3 text-sm font-bold text-red-700">Remove</button></div>)}</div></section>)}
    </div>}

    {step === 3 && <div className="space-y-5">
      <header><p className="text-sm font-black uppercase tracking-[0.18em] text-[#5b8c3a]">Review</p><h1 className="mt-2 text-3xl font-black md:text-4xl">Make the plan real.</h1><p className="mt-2 text-[#667269]">Review the agreement, weekly baseline and goals before saving them to {selectedClient?.name}’s record.</p></header>
      <section className="grid gap-4 md:grid-cols-3">{(["FIRST_28_DAYS", "MEDIUM_TERM", "LONG_TERM"] as Horizon[]).map((horizon) => <article key={horizon} className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm font-black uppercase tracking-wide text-[#5b8c3a]">{goalMeta[horizon].title}</p><ul className="mt-3 space-y-2">{goals.filter((goal) => goal.horizon === horizon && goal.title.trim()).map((goal) => <li key={goal.id} className="font-bold">{goal.title}{goal.measurement && <span className="block text-sm font-normal text-[#667269]">{goal.measurement}</span>}</li>)}</ul><button type="button" onClick={() => setStep(2)} className="mt-4 text-sm font-bold text-[#315f20]">Edit goals</button></article>)}</section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><div className="flex items-center justify-between"><div><p className="text-sm font-black uppercase tracking-wide text-[#5b8c3a]">Weekly baseline</p><h2 className="text-xl font-black">Pain {weekly.painLevel}/10 · Hunger {weekly.hungerLevel}/5 · {weekly.totalSleepHours || "—"} sleep hours</h2></div><button type="button" onClick={() => setStep(1)} className="text-sm font-bold text-[#315f20]">Edit check-in</button></div><p className="mt-3 text-[#667269]">{weekly.weekReflection || "Weekly reflection is not complete."}</p></section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><div className="flex items-center justify-between"><div><p className="text-sm font-black uppercase tracking-wide text-[#5b8c3a]">Agreement</p><h2 className="text-xl font-black">Acknowledged by {agreement.acknowledgedName || "—"}</h2></div><button type="button" onClick={() => setStep(0)} className="text-sm font-bold text-[#315f20]">Edit agreement</button></div></section>
      {!canSubmit && <p className="rounded-xl bg-[#fff3df] p-4 text-sm font-bold text-[#805a19]">Some required answers or commitments are still missing. Use the edit links above, then return here.</p>}
    </div>}

    {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 font-bold text-red-800">{error}</p>}
    {success && <p role="status" className="mt-6 rounded-xl bg-[#e5f5d9] p-4 font-bold text-[#315f20]">{success}</p>}
    <footer className="sticky bottom-0 mt-8 flex items-center justify-between gap-3 border-t border-[#dce4dc] bg-[#f5f7f5]/95 py-4 backdrop-blur"><button type="button" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))} className="rounded-lg border border-[#b8c5b9] px-4 py-3 font-bold disabled:opacity-30">Back</button>{step < steps.length - 1 ? <button type="button" onClick={() => { setStep((current) => Math.min(steps.length - 1, current + 1)); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-lg bg-[#172019] px-5 py-3 font-black text-white">Continue</button> : <button type="submit" disabled={saving || !canSubmit} className="rounded-lg bg-[#5b8c3a] px-5 py-3 font-black text-white disabled:opacity-40">{saving ? "Saving…" : "Submit onboarding"}</button>}</footer>
  </form>;
}
