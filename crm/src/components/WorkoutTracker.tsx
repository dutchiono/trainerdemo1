"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type Exercise = { id: string; movement: string; sets: string | null; reps: string | null; target: string | null; intensity: string | null; rest: string | null; cues: string | null; intent: string | null };
type Template = { id: string; name: string; dayLabel: string; purpose: string | null; exercises: Exercise[] };
type SavedResult = { exerciseId: string; completed: boolean; actualSets: string; actualReps: string; load: string; rpe: string; rir: string; notes: string };
type SavedSession = { templateId: string; weekNumber: number; status: string; painLevel: number | null; notes: string; results: SavedResult[] };

export function WorkoutTracker({ assignmentId, durationWeeks, templates, sessions }: { assignmentId: string; durationWeeks: number; templates: Template[]; sessions: SavedSession[] }) {
  const router = useRouter();
  const [week, setWeek] = useState(1);
  const [message, setMessage] = useState("");

  async function save(formElement: HTMLFormElement, template: Template, status: "IN_PROGRESS" | "COMPLETED" | "SKIPPED") {
    const form = new FormData(formElement);
    const number = (name: string) => form.get(name) ? Number(form.get(name)) : null;
    const results = template.exercises.map((exercise) => ({ exerciseId: exercise.id, completed: form.get(`completed:${exercise.id}`) === "on", actualSets: String(form.get(`sets:${exercise.id}`) || ""), actualReps: String(form.get(`reps:${exercise.id}`) || ""), load: String(form.get(`load:${exercise.id}`) || ""), rpe: number(`rpe:${exercise.id}`), rir: number(`rir:${exercise.id}`), notes: String(form.get(`notes:${exercise.id}`) || "") }));
    const response = await fetch("/api/workouts/log", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assignmentId, templateId: template.id, weekNumber: week, status, painLevel: number("painLevel"), notes: String(form.get("sessionNotes") || ""), results }) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? `${template.name} saved.` : result.error || "Could not save workout");
    if (response.ok) router.refresh();
  }

  return <>
    <div className="mb-4 flex items-center gap-3"><label htmlFor="workout-week" className="text-sm font-bold">Week</label><select id="workout-week" value={week} onChange={(event) => setWeek(Number(event.target.value))} className="rounded-lg border border-field-stone bg-white px-3 py-2">{Array.from({ length: durationWeeks }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select>{message && <p role="status" className="text-sm text-field-support-ink">{message}</p>}</div>
    <div className="space-y-5">{templates.map((template) => {
      const saved = sessions.find((session) => session.templateId === template.id && session.weekNumber === week);
      const savedResults = new Map(saved?.results.map((result) => [result.exerciseId, result]));
      return <form key={`${template.id}:${week}`} onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(event.currentTarget, template, "IN_PROGRESS"); }} className="overflow-hidden rounded-2xl border border-field-line bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-field-line p-5"><div><p className="text-xs font-black tracking-widest text-field-forest">{template.dayLabel}</p><h2 className="text-xl font-black">{template.name}</h2><p className="text-sm text-field-muted">{template.purpose}</p></div><span className="rounded-full bg-field-surface-muted px-3 py-1 text-xs font-black">{saved?.status.replaceAll("_", " ") || "NOT STARTED"}</span></div>
        <div className="divide-y divide-[#E4E1D9]">{template.exercises.map((exercise) => {
          const result = savedResults.get(exercise.id);
          return <details key={exercise.id} className="group p-4"><summary className="flex cursor-pointer list-none items-start gap-3"><input name={`completed:${exercise.id}`} type="checkbox" defaultChecked={result?.completed} onClick={(event) => event.stopPropagation()} className="mt-1 size-5 accent-field-forest" /><span className="min-w-0 flex-1"><strong className="block">{exercise.movement}</strong><span className="text-sm text-field-muted">{[exercise.sets && `${exercise.sets} sets`, exercise.reps && `${exercise.reps} reps`, exercise.target, exercise.rest && `${exercise.rest} rest`].filter(Boolean).join(" · ")}</span></span><span className="text-sm font-bold text-field-forest">Details</span></summary><div className="ml-8 mt-4 grid gap-3"><div className="grid gap-3 sm:grid-cols-5"><input name={`sets:${exercise.id}`} defaultValue={result?.actualSets} placeholder="Actual sets" className="rounded-lg border border-field-stone px-3 py-2 text-sm" /><input name={`reps:${exercise.id}`} defaultValue={result?.actualReps} placeholder="Actual reps" className="rounded-lg border border-field-stone px-3 py-2 text-sm" /><input name={`load:${exercise.id}`} defaultValue={result?.load} placeholder="Weight/load" className="rounded-lg border border-field-stone px-3 py-2 text-sm" /><input name={`rpe:${exercise.id}`} defaultValue={result?.rpe} type="number" min="0" max="10" step="0.5" placeholder="RPE" className="rounded-lg border border-field-stone px-3 py-2 text-sm" /><input name={`rir:${exercise.id}`} defaultValue={result?.rir} type="number" min="0" max="10" step="0.5" placeholder="RIR" className="rounded-lg border border-field-stone px-3 py-2 text-sm" /></div>{exercise.cues && <p className="text-sm"><strong>Cues:</strong> {exercise.cues}</p>}{exercise.intent && <p className="text-sm"><strong>Intent:</strong> {exercise.intent}</p>}<textarea name={`notes:${exercise.id}`} defaultValue={result?.notes} placeholder="Exercise notes" className="min-h-20 rounded-lg border border-field-stone px-3 py-2 text-sm" /></div></details>;
        })}</div>
        <div className="grid gap-3 border-t border-field-line bg-field-mist p-4 sm:grid-cols-[130px_1fr_auto_auto_auto]"><input name="painLevel" defaultValue={saved?.painLevel ?? ""} type="number" min="0" max="10" placeholder="Pain 0-10" className="rounded-lg border border-field-stone px-3 py-2" /><input name="sessionNotes" defaultValue={saved?.notes} placeholder="Workout notes" className="rounded-lg border border-field-stone px-3 py-2" /><button type="submit" className="rounded-lg border border-field-stone px-4 py-2 font-bold">Save</button><button type="button" onClick={(event) => { if (event.currentTarget.form) void save(event.currentTarget.form, template, "SKIPPED"); }} className="rounded-lg border border-field-stone px-4 py-2 font-bold">Skip</button><button type="button" onClick={(event) => { if (event.currentTarget.form) void save(event.currentTarget.form, template, "COMPLETED"); }} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Complete</button></div>
      </form>;
    })}</div>
  </>;
}
