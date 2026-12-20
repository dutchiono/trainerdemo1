"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTemplateChangeReview } from "@/components/TemplateChangeReview";

type Reference = { type: "SESSION_FOCUS" | "INTENSITY"; name: string; intent: string; purpose: string };
type LibraryExercise = { name: string; focus: string; role: string; subcategory: string; notes?: string; cues?: string; intent?: string; defaultRest?: string; defaultIntensity?: string; defaultTarget?: string; videoUrl?: string };
type ExerciseFields = { movement: string; sets: string; reps: string; target: string; intensity: string; intensityDescription: string; rest: string; cues: string; intent: string; videoUrl: string };
type WeekOverride = Partial<ExerciseFields>;
type Exercise = ExerciseFields & { sourceId?: string; libraryFocus: string; libraryRole: string; weekOverrides: Record<string, WeekOverride> };
type Workout = { sourceId?: string; name: string; dayLabel: string; scheduledDays: number[]; sessionFocus: string; bodyFocus: string; purpose: string; exercises: Exercise[] };
export type WorkoutProgramDraft = { revisionId?: string; name: string; description: string; durationWeeks: number; phaseName: string; phaseOverview: string; phaseGoal: string; phaseStage: "START" | "MIDDLE" | "END" | "CUSTOM"; startWeek: number; endWeek: number; trackKey: string; workouts: Workout[] };

const input = "rounded-lg border border-field-stone bg-white px-3 py-2";
function copyWorkout(workout: Workout): Workout {
  return { ...structuredClone(workout), sourceId: undefined, name: `${workout.name} copy`, exercises: workout.exercises.map((exercise) => ({ ...structuredClone(exercise), sourceId: undefined })) };
}
const emptyExercise: Exercise = { movement: "", libraryFocus: "", libraryRole: "", sets: "", reps: "", target: "", intensity: "", intensityDescription: "", rest: "", cues: "", intent: "", videoUrl: "", weekOverrides: {} };

function ExerciseLookup({ value, entries, onSelect, label = "Exercise" }: { value: string; entries: LibraryExercise[]; onSelect: (name: string) => void; label?: string }) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => !needle || `${entry.name} ${entry.focus} ${entry.role} ${entry.subcategory}`.toLowerCase().includes(needle)).slice(0, 20);
  }, [entries, query]);

  return <div className="relative">
    <input
      aria-label={label}
      value={open ? query : value}
      onFocus={(event) => { setQuery(value); setOpen(true); event.currentTarget.select(); }}
      onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { setQuery(value); setOpen(false); }
        if (event.key === "Enter" && matches[0]) { event.preventDefault(); onSelect(matches[0].name); setQuery(matches[0].name); setOpen(false); }
      }}
      placeholder="Search exercises…"
      className={`${input} w-full`}
    />
    {open && <div className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-field-stone bg-white p-1 shadow-2xl">
      <div className="sticky top-0 flex items-center justify-between bg-white px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-field-muted"><span>{entries.length} available</span><button type="button" onClick={() => { setQuery(value); setOpen(false); }} className="rounded px-2 py-1 text-field-forest">Close</button></div>
      {matches.map((entry) => <button key={`${entry.focus}:${entry.role}:${entry.name}`} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { onSelect(entry.name); setQuery(entry.name); setOpen(false); }} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-field-surface-muted"><strong className="block text-sm">{entry.name}</strong><span className="text-xs text-field-muted">{[entry.focus, entry.role, entry.subcategory].filter(Boolean).join(" · ")}</span></button>)}
      {!matches.length && <p className="px-3 py-6 text-center text-sm text-field-muted">No matching exercises.</p>}
    </div>}
  </div>;
}

function moved<T>(items: T[], from: number, to: number) {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function WorkoutProgramEditor({ programId, initial, references, exerciseLibrary, sessionLibrary }: { programId: string; initial: WorkoutProgramDraft; references: Reference[]; exerciseLibrary: LibraryExercise[]; sessionLibrary: { id: string; label: string; workout: Workout }[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [savedDraft, setSavedDraft] = useState(initial);
  const [message, setMessage] = useState("");
  const { review, busy: saving, dialog } = useTemplateChangeReview(setMessage);
  const [sessionToCopy, setSessionToCopy] = useState("");
  const [activeWorkout, setActiveWorkout] = useState(0);
  const focusOptions = useMemo(() => references.filter((entry) => entry.type === "SESSION_FOCUS").map((entry) => entry.name), [references]);
  const intensityOptions = useMemo(() => references.filter((entry) => entry.type === "INTENSITY").map((entry) => entry.name), [references]);
  const exerciseFocusOptions = useMemo(() => [...new Set(exerciseLibrary.map((entry) => entry.focus))], [exerciseLibrary]);

  function setWorkout(index: number, patch: Partial<Workout>) {
    setDraft((current) => ({ ...current, workouts: current.workouts.map((workout, itemIndex) => itemIndex === index ? { ...workout, ...patch } : workout) }));
  }

  function setExercise(workoutIndex: number, exerciseIndex: number, field: keyof Exercise, value: string) {
    setDraft((current) => ({ ...current, workouts: current.workouts.map((workout, itemIndex) => {
      if (itemIndex !== workoutIndex) return workout;
      return { ...workout, exercises: workout.exercises.map((exercise, rowIndex) => {
        if (rowIndex !== exerciseIndex) return exercise;
        if (field === "movement") {
          const selected = exerciseLibrary.find((entry) => entry.name === value && (!exercise.libraryFocus || entry.focus === exercise.libraryFocus) && (!exercise.libraryRole || entry.role === exercise.libraryRole));
          if (!selected) return { ...exercise, movement: value };
          const defaultIntensity = selected.defaultIntensity || exercise.intensity;
          const intensityReference = references.find((entry) => entry.type === "INTENSITY" && entry.name === defaultIntensity);
          return { ...exercise, movement: value, cues: selected.cues || selected.notes || "", intent: selected.intent || "", rest: selected.defaultRest || "", target: selected.defaultTarget || "", videoUrl: selected.videoUrl || "", intensity: defaultIntensity, intensityDescription: intensityReference?.purpose || intensityReference?.intent || "" };
        }
        if (field === "intensity") {
          const intensityReference = references.find((entry) => entry.type === "INTENSITY" && entry.name === value);
          return { ...exercise, intensity: value, intensityDescription: intensityReference?.purpose || intensityReference?.intent || "" };
        }
        return { ...exercise, [field]: value };
      }) };
    }) }));
  }

  function setWeekOverride(workoutIndex: number, exerciseIndex: number, week: string, patch: WeekOverride | null) {
    setDraft((current) => ({ ...current, workouts: current.workouts.map((workout, itemIndex) => {
      if (itemIndex !== workoutIndex) return workout;
      return { ...workout, exercises: workout.exercises.map((exercise, rowIndex) => {
        if (rowIndex !== exerciseIndex) return exercise;
        const next = { ...exercise.weekOverrides };
        if (patch === null) delete next[week];
        else next[week] = { ...(next[week] || {}), ...patch };
        return { ...exercise, weekOverrides: next };
      }) };
    }) }));
  }

  function save() {
    const issue = !draft.name.trim() ? "Enter a program name."
      : !draft.phaseName.trim() ? "Enter a phase name."
        : !draft.workouts.length ? "Add at least one session."
          : draft.workouts.some((workout) => !workout.scheduledDays.length) ? "Every session needs at least one program day."
            : draft.workouts.some((workout) => !workout.exercises.length || workout.exercises.some((exercise) => !exercise.movement.trim())) ? "Every session needs at least one selected exercise."
              : "";
    if (issue) { setMessage(issue); return; }
    void review({ kind: "WORKOUT", programId, mutation: draft }, (result) => {
      const next = result.revisionId ? { ...draft, revisionId: result.revisionId } : draft;
      setDraft(next);
      setSavedDraft(next);
      if (result.revisionId) router.replace(`/workouts/programs/${programId}?phase=${result.revisionId}`);
      else router.refresh();
    }, () => {
      setDraft(savedDraft);
      setActiveWorkout(0);
      setSessionToCopy("");
    });
  }

  function copySession() {
    const source = sessionLibrary.find((item) => item.id === sessionToCopy);
    if (!source) return;
    const workout = structuredClone(source.workout);
    setDraft((current) => ({ ...current, workouts: [...current.workouts, copyWorkout(workout)] }));
    setActiveWorkout(draft.workouts.length);
    setSessionToCopy("");
  }

  return <>
  <div inert={saving} className="space-y-6">
    <details className="border-y border-field-line bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3"><span><strong>Program and phase setup</strong><small className="ml-2 text-field-muted">{draft.durationWeeks} weeks · {draft.phaseName} · W{draft.startWeek}–{draft.endWeek} · {draft.trackKey}</small></span><span className="text-sm font-bold">Edit</span></summary>
    <section className="grid gap-4 border-t border-field-line p-4 lg:grid-cols-4">
      <label className="grid gap-1 font-bold lg:col-span-3">Program name<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={input} /></label>
      <label className="grid gap-1 font-bold">Total weeks<input type="number" min="1" max="260" value={draft.durationWeeks} onChange={(event) => setDraft({ ...draft, durationWeeks: Number(event.target.value) })} className={input} /></label>
      <label className="grid gap-1 font-bold lg:col-span-4">Description<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} className={`${input} min-h-20`} /></label>
      <label className="grid gap-1 font-bold lg:col-span-2">Phase name<input value={draft.phaseName} onChange={(event) => setDraft({ ...draft, phaseName: event.target.value })} className={input} /></label>
      <label className="grid gap-1 font-bold">Stage<select value={draft.phaseStage} onChange={(event) => setDraft({ ...draft, phaseStage: event.target.value as WorkoutProgramDraft["phaseStage"] })} className={input}><option value="START">Starting point</option><option value="MIDDLE">Middle</option><option value="END">End point</option><option value="CUSTOM">Custom</option></select></label>
      <label className="grid gap-1 font-bold">Athlete track<input value={draft.trackKey} onChange={(event) => setDraft({ ...draft, trackKey: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "_") })} placeholder="STANDARD" className={input} /></label>
      <label className="grid gap-1 font-bold">Starts week<input type="number" min="1" max={draft.durationWeeks} value={draft.startWeek} onChange={(event) => setDraft({ ...draft, startWeek: Number(event.target.value) })} className={input} /></label>
      <label className="grid gap-1 font-bold">Ends week<input type="number" min={draft.startWeek} max={draft.durationWeeks} value={draft.endWeek} onChange={(event) => setDraft({ ...draft, endWeek: Number(event.target.value) })} className={input} /></label>
      <div className="rounded-lg bg-field-surface-muted p-3 text-sm text-field-support-ink lg:col-span-2"><strong className="block text-field-forest">Weeks {draft.startWeek}–{draft.endWeek} · {draft.trackKey || "STANDARD"}</strong>The athlete automatically receives this phase when their calendar reaches this range.</div>
      <label className="grid gap-1 font-bold lg:col-span-2">Phase overview<textarea value={draft.phaseOverview} onChange={(event) => setDraft({ ...draft, phaseOverview: event.target.value })} className={`${input} min-h-28`} /></label>
      <label className="grid gap-1 font-bold lg:col-span-2">Phase goal<textarea value={draft.phaseGoal} onChange={(event) => setDraft({ ...draft, phaseGoal: event.target.value })} className={`${input} min-h-28`} /></label>
    </section></details>

    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-black">Sessions</h2><p className="text-sm text-field-muted">Choose one session, then edit its exercises.</p></div><div className="flex flex-wrap items-center gap-2"><select aria-label="Reusable session" value={sessionToCopy} onChange={(event) => setSessionToCopy(event.target.value)} className={input}><option value="">Copy an existing session…</option>{sessionLibrary.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select><button type="button" disabled={!sessionToCopy} onClick={copySession} className="rounded-lg border border-field-stone bg-white px-4 py-2 font-bold disabled:opacity-40">Copy</button><button type="button" onClick={() => { setActiveWorkout(draft.workouts.length); setDraft((current) => ({ ...current, workouts: [...current.workouts, { name: "New workout", dayLabel: "Day", scheduledDays: [1], sessionFocus: focusOptions[0] || "Practice", bodyFocus: "", purpose: "", exercises: [{ ...emptyExercise }] }] })); }} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">New session</button></div></div>
      <nav aria-label="Sessions in this phase" className="mb-3 flex gap-2 overflow-x-auto border-y border-field-line py-3">{draft.workouts.map((workout, index) => <button key={index} type="button" onClick={() => setActiveWorkout(index)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-black ${activeWorkout === index ? "bg-field-forest text-white" : "border border-field-stone bg-white"}`}><span className="mr-2 opacity-60">{index + 1}</span>{workout.name || "Untitled session"}</button>)}</nav>
      <div>{draft.workouts.map((workout, workoutIndex) => workoutIndex !== activeWorkout ? null : <article key={workoutIndex} className="overflow-visible border-y border-field-line bg-white">
        <div className="grid gap-3 rounded-t-2xl border-b border-field-line bg-field-mist p-4 lg:grid-cols-[1fr_130px_1fr_auto]">
          <input value={workout.name} onChange={(event) => setWorkout(workoutIndex, { name: event.target.value })} placeholder="Session name" className={input} />
          <input value={workout.dayLabel} onChange={(event) => setWorkout(workoutIndex, { dayLabel: event.target.value })} placeholder="Day label" className={input} />
          <select value={workout.sessionFocus} onChange={(event) => setWorkout(workoutIndex, { sessionFocus: event.target.value })} className={input}>{focusOptions.map((option) => <option key={option}>{option}</option>)}</select>
          <div className="flex gap-1"><button type="button" disabled={workoutIndex === 0} onClick={() => { setActiveWorkout(workoutIndex - 1); setDraft((current) => ({ ...current, workouts: moved(current.workouts, workoutIndex, workoutIndex - 1) })); }} aria-label="Move session left" className="rounded-lg border border-field-stone bg-white px-3 py-2 disabled:opacity-30">←</button><button type="button" disabled={workoutIndex === draft.workouts.length - 1} onClick={() => { setActiveWorkout(workoutIndex + 1); setDraft((current) => ({ ...current, workouts: moved(current.workouts, workoutIndex, workoutIndex + 1) })); }} aria-label="Move session right" className="rounded-lg border border-field-stone bg-white px-3 py-2 disabled:opacity-30">→</button><button type="button" onClick={() => { setActiveWorkout(workoutIndex + 1); setDraft((current) => ({ ...current, workouts: [...current.workouts.slice(0, workoutIndex + 1), copyWorkout(workout), ...current.workouts.slice(workoutIndex + 1)] })); }} className="rounded-lg border border-field-stone bg-white px-3 py-2 text-sm font-bold">Copy</button><button type="button" onClick={() => { setActiveWorkout(Math.max(0, workoutIndex - 1)); setDraft((current) => ({ ...current, workouts: current.workouts.filter((_, index) => index !== workoutIndex) })); }} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove</button></div>
          <div className="lg:col-span-4"><span className="mb-2 block text-xs font-bold uppercase tracking-wide text-field-muted">Program days</span><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 7].map((day) => { const active = workout.scheduledDays.includes(day); return <button key={day} type="button" aria-pressed={active} onClick={() => setWorkout(workoutIndex, { scheduledDays: active ? (workout.scheduledDays.length > 1 ? workout.scheduledDays.filter((item) => item !== day) : workout.scheduledDays) : [...workout.scheduledDays, day].sort() })} className={`rounded-full px-3 py-1.5 text-xs font-bold ${active ? "bg-field-forest text-white" : "border border-field-stone bg-white text-field-muted"}`}>Day {day}</button>; })}</div></div>
          <input value={workout.bodyFocus} onChange={(event) => setWorkout(workoutIndex, { bodyFocus: event.target.value })} placeholder="Body focus" className={`${input} lg:col-span-2`} />
          <input value={workout.purpose} onChange={(event) => setWorkout(workoutIndex, { purpose: event.target.value })} placeholder="Session purpose" className={`${input} lg:col-span-3`} />
        </div>
        <div className="divide-y divide-[#E7E4DC]">{workout.exercises.map((exercise, exerciseIndex) => {
          const roleOptions = [...new Set(exerciseLibrary.filter((entry) => !exercise.libraryFocus || entry.focus === exercise.libraryFocus).map((entry) => entry.role))];
          const availableExercises = exerciseLibrary.filter((entry) => (!exercise.libraryFocus || entry.focus === exercise.libraryFocus) && (!exercise.libraryRole || entry.role === exercise.libraryRole));
          const overrideWeeks = Object.keys(exercise.weekOverrides).sort((a, b) => Number(a) - Number(b));
          return <details key={exerciseIndex} className="p-4" open={!exercise.movement}><summary className="cursor-pointer list-none font-black">{exercise.movement || `Exercise ${exerciseIndex + 1}`} <span className="ml-2 text-sm font-normal text-field-muted">{[exercise.sets && `${exercise.sets} sets`, exercise.reps && `${exercise.reps} reps`, exercise.intensity, overrideWeeks.length && `${overrideWeeks.length} weekly changes`].filter(Boolean).join(" · ")}</span></summary>
            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <select aria-label="Exercise focus" value={exercise.libraryFocus} onChange={(event) => { setExercise(workoutIndex, exerciseIndex, "libraryFocus", event.target.value); setExercise(workoutIndex, exerciseIndex, "libraryRole", ""); setExercise(workoutIndex, exerciseIndex, "movement", ""); }} className={input}><option value="">Select focus</option>{exerciseFocusOptions.map((option) => <option key={option}>{option}</option>)}</select>
              <select aria-label="Exercise role" value={exercise.libraryRole} onChange={(event) => { setExercise(workoutIndex, exerciseIndex, "libraryRole", event.target.value); setExercise(workoutIndex, exerciseIndex, "movement", ""); }} className={input}><option value="">Select role</option>{roleOptions.map((option) => <option key={option}>{option}</option>)}</select>
              <div className="lg:col-span-2"><ExerciseLookup value={exercise.movement} entries={availableExercises} onSelect={(name) => setExercise(workoutIndex, exerciseIndex, "movement", name)} label={`Exercise ${exerciseIndex + 1} movement`} /></div>
              <input value={exercise.sets} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "sets", event.target.value)} placeholder="Sets" className={input} />
              <input value={exercise.reps} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "reps", event.target.value)} placeholder="Reps" className={input} />
              <input value={exercise.target} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "target", event.target.value)} placeholder="RIR / RPE / weight" className={input} />
              <select value={exercise.intensity} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "intensity", event.target.value)} className={input}><option value="">No intensity flag</option>{intensityOptions.map((option) => <option key={option}>{option}</option>)}</select>
              <input value={exercise.rest} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "rest", event.target.value)} placeholder="Rest" className={input} />
              <input value={exercise.intensityDescription} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "intensityDescription", event.target.value)} placeholder="Intensity purpose" className={input} />
              <input value={exercise.videoUrl} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "videoUrl", event.target.value)} placeholder="Demo video URL" className={`${input} md:col-span-2`} />
              <textarea value={exercise.cues} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "cues", event.target.value)} placeholder="Cues" className={`${input} min-h-24 md:col-span-2`} />
              <textarea value={exercise.intent} onChange={(event) => setExercise(workoutIndex, exerciseIndex, "intent", event.target.value)} placeholder="Intent" className={`${input} min-h-24 md:col-span-2`} />

              <details className="rounded-xl border border-field-line bg-field-mist p-3 md:col-span-2 lg:col-span-4"><summary className="cursor-pointer font-black">Weekly progression · {overrideWeeks.length} change{overrideWeeks.length === 1 ? "" : "s"}</summary><p className="mt-1 text-sm text-field-muted">Only enter what changes. Blank fields keep the base prescription.</p><div className="mt-3 space-y-3">{overrideWeeks.map((week) => { const override = exercise.weekOverrides[week]; return <div key={week} className="grid gap-2 rounded-lg border border-field-line bg-white p-3 md:grid-cols-[80px_1.5fr_repeat(3,1fr)_auto]"><label className="grid gap-1 text-xs font-bold">Week<input value={week} readOnly className={input} /></label><label className="grid gap-1 text-xs font-bold">Movement<ExerciseLookup value={override.movement || ""} entries={exerciseLibrary} onSelect={(name) => setWeekOverride(workoutIndex, exerciseIndex, week, { movement: name })} label={`Week ${week} alternate movement`} /></label><label className="grid gap-1 text-xs font-bold">Sets<input value={override.sets || ""} onChange={(event) => setWeekOverride(workoutIndex, exerciseIndex, week, { sets: event.target.value })} className={input} /></label><label className="grid gap-1 text-xs font-bold">Reps<input value={override.reps || ""} onChange={(event) => setWeekOverride(workoutIndex, exerciseIndex, week, { reps: event.target.value })} className={input} /></label><label className="grid gap-1 text-xs font-bold">Target<input value={override.target || ""} onChange={(event) => setWeekOverride(workoutIndex, exerciseIndex, week, { target: event.target.value })} className={input} /></label><button type="button" onClick={() => setWeekOverride(workoutIndex, exerciseIndex, week, null)} className="self-end rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove</button></div>; })}</div><button type="button" onClick={() => { const week = Array.from({ length: Math.max(0, draft.endWeek - draft.startWeek + 1) }, (_, index) => String(draft.startWeek + index)).find((item) => !exercise.weekOverrides[item]); if (week) setWeekOverride(workoutIndex, exerciseIndex, week, {}); }} className="mt-3 rounded-lg border border-field-stone bg-white px-3 py-2 text-sm font-bold">Add week change</button></details>
              <div className="flex flex-wrap gap-2 md:col-span-2 lg:col-span-4"><button type="button" disabled={exerciseIndex === 0} onClick={() => setWorkout(workoutIndex, { exercises: moved(workout.exercises, exerciseIndex, exerciseIndex - 1) })} className="rounded-lg border border-field-stone px-3 py-2 text-sm font-bold disabled:opacity-30">Move up</button><button type="button" disabled={exerciseIndex === workout.exercises.length - 1} onClick={() => setWorkout(workoutIndex, { exercises: moved(workout.exercises, exerciseIndex, exerciseIndex + 1) })} className="rounded-lg border border-field-stone px-3 py-2 text-sm font-bold disabled:opacity-30">Move down</button><button type="button" onClick={() => setWorkout(workoutIndex, { exercises: [...workout.exercises.slice(0, exerciseIndex + 1), structuredClone(exercise), ...workout.exercises.slice(exerciseIndex + 1)] })} className="rounded-lg border border-field-stone px-3 py-2 text-sm font-bold">Duplicate</button><button type="button" onClick={() => setWorkout(workoutIndex, { exercises: workout.exercises.filter((_, index) => index !== exerciseIndex) })} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Remove exercise</button></div>
            </div>
          </details>;
        })}</div>
        <div className="border-t border-field-line p-4"><button type="button" onClick={() => setWorkout(workoutIndex, { exercises: [...workout.exercises, { ...emptyExercise, libraryFocus: exerciseFocusOptions[0] || "", intensity: intensityOptions[0] || "" }] })} className="rounded-lg border border-field-stone px-3 py-2 font-bold">Add exercise</button></div>
      </article>)}</div>
    </section>

    <div className="mb-24 grid min-w-0 gap-3 rounded-xl border border-field-stone bg-field-surface-muted p-4 shadow-lg md:sticky md:bottom-4 md:z-10 md:mb-0 md:flex md:flex-wrap md:items-center md:justify-end">{message && <p role="status" className="text-sm font-bold md:mr-auto">{message}</p>}<span className="text-sm text-field-support-ink">Review changes before saving. Past workout logs stay unchanged.</span><button type="button" disabled={saving} onClick={save} className="w-full rounded-lg bg-field-forest px-5 py-3 font-black text-white disabled:opacity-60 md:w-auto">{saving ? "Reviewing…" : "Save changes"}</button></div>
  </div>
  {dialog}
  </>;
}
