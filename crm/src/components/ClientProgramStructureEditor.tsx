"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type Exercise = { id: string; movement: string; sets: string | null; reps: string | null };
type Session = { id: string; name: string; dayLabel: string; dayNumber: number; startWeek: number; endWeek: number; exercises: Exercise[] };
type Item = { id: string; title: string; target: string | null };
type Routine = { id: string; name: string; dayOffset: number; type: string; items: Item[] };

const field = "min-w-0 rounded-lg border border-field-stone bg-white px-3 py-2 text-sm";
const saveButton = "rounded-lg border border-field-forest px-3 py-2 text-sm font-bold";

type HabitOccurrence = { routine: Routine; item: Item };
function groupedHabits(routines: Routine[]) {
  const groups = new Map<string, { label: string; occurrences: HabitOccurrence[] }>();
  for (const routine of [...routines].sort((a, b) => a.dayOffset - b.dayOffset)) {
    for (const item of routine.items) {
      const title = item.title.trim().replace(/\s+/g, " ");
      const key = title.toLowerCase();
      const group = groups.get(key) ?? { label: title || "Unnamed habit", occurrences: [] };
      group.occurrences.push({ routine, item });
      groups.set(key, group);
    }
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
}

function habitDayLabel(dayOffset: number) {
  return `Week ${Math.floor(dayOffset / 7) + 1} · Day ${(dayOffset % 7) + 1}`;
}

function HabitDisclosureArrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="size-4 shrink-0 transition-transform group-open/habit:rotate-90">
      <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClientProgramStructureEditor({
  assignmentId,
  sessions,
  routines,
  exerciseLibrary,
}: {
  assignmentId: string;
  sessions: Session[];
  routines: Routine[];
  exerciseLibrary: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function send(payload: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    const response = await fetch(`/api/program-assignments/${assignmentId}/structure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) return setMessage(body.error || "Could not update structure");
    router.refresh();
  }

  function submit(event: FormEvent<HTMLFormElement>, payload: Record<string, unknown>, reset = false) {
    event.preventDefault();
    const form = event.currentTarget;
    void send({ ...payload, data: Object.fromEntries(new FormData(form)) });
    if (reset) form.reset();
  }

  const controls = (category: string, entity: string, targetId: string) => (
    <span className="flex shrink-0 gap-2">
      <button type="button" disabled={busy} onClick={() => send({ category, entity, targetId, action: "MOVE", direction: "UP" })} className="text-xs font-bold underline">Up</button>
      <button type="button" disabled={busy} onClick={() => send({ category, entity, targetId, action: "MOVE", direction: "DOWN" })} className="text-xs font-bold underline">Down</button>
      <button type="button" disabled={busy} onClick={() => send({ category, entity, targetId, action: "REMOVE" })} className="text-xs font-bold text-red-700 underline">Remove</button>
    </span>
  );

  return (
    <section className="space-y-10">
      <div>
        <h2 className="text-xl font-black">Client program structure</h2>
        <p className="text-sm text-field-muted">Add, edit, order, or remove this athlete&apos;s sessions and days. Source templates do not change.</p>
      </div>

      <section>
        <h3 className="font-black">1. Workout sessions</h3>
        <form onSubmit={(event) => submit(event, { category: "WORKOUT", entity: "SESSION", action: "ADD" }, true)} className="mt-2 grid gap-2 border-y border-field-line py-3 md:grid-cols-[2fr_1.2fr_90px_90px_auto]">
          <input name="name" required placeholder="Session name" className={field} />
          <input name="dayLabel" required placeholder="Day label" className={field} />
          <input name="dayNumber" type="number" min="1" max="7" defaultValue="1" aria-label="Day number" className={field} />
          <input name="startWeek" type="number" min="1" defaultValue="1" aria-label="Start week" className={field} />
          <button disabled={busy} className="rounded-lg bg-field-forest px-3 py-2 font-bold text-white">Add session</button>
        </form>
        <div className="divide-y divide-[#D9D5CC]">
          {sessions.map((session) => (
            <details key={session.id} className="group py-1">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="shrink-0 text-xs text-field-muted transition-transform group-open:rotate-90">▸</span>
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <strong className="break-words">{session.name}</strong>
                  <span className="text-sm text-field-muted">{session.dayLabel} · weeks {session.startWeek}–{session.endWeek}</span>
                </span>
                <span className="shrink-0 text-xs text-field-muted">{session.exercises.length} {session.exercises.length === 1 ? "exercise" : "exercises"}</span>
              </summary>
              <form onSubmit={(event) => submit(event, { category: "WORKOUT", entity: "SESSION", action: "UPDATE", targetId: session.id })} className="grid gap-2 md:grid-cols-[2fr_1.2fr_80px_80px_80px_auto_auto]">
                <input name="name" defaultValue={session.name} aria-label="Session name" className={field} />
                <input name="dayLabel" defaultValue={session.dayLabel} aria-label="Day label" className={field} />
                <input name="dayNumber" type="number" min="1" max="7" defaultValue={session.dayNumber} aria-label="Day number" className={field} />
                <input name="startWeek" type="number" min="1" defaultValue={session.startWeek} aria-label="Start week" className={field} />
                <input name="endWeek" type="number" min="1" defaultValue={session.endWeek} aria-label="End week" className={field} />
                <button disabled={busy} className={saveButton}>Save</button>
                {controls("WORKOUT", "SESSION", session.id)}
              </form>
              <div className="mt-3 divide-y divide-[#E7E4DC] border-y border-field-line">
                {session.exercises.map((exercise) => (
                  <form key={exercise.id} onSubmit={(event) => submit(event, { category: "WORKOUT", entity: "EXERCISE", action: "UPDATE", targetId: exercise.id })} className="grid gap-2 py-2 md:grid-cols-[2fr_100px_100px_auto_auto]">
                    <select name="movement" defaultValue={exercise.movement} aria-label="Exercise" className={field}>
                      {!exerciseLibrary.includes(exercise.movement) && <option>{exercise.movement}</option>}
                      {exerciseLibrary.map((name) => <option key={name}>{name}</option>)}
                    </select>
                    <input name="sets" defaultValue={exercise.sets || ""} placeholder="Sets" className={field} />
                    <input name="reps" defaultValue={exercise.reps || ""} placeholder="Reps" className={field} />
                    <button disabled={busy} className={saveButton}>Save</button>
                    {controls("WORKOUT", "EXERCISE", exercise.id)}
                  </form>
                ))}
              </div>
              <form onSubmit={(event) => submit(event, { category: "WORKOUT", entity: "EXERCISE", action: "ADD", parentId: session.id }, true)} className="mt-2 grid gap-2 md:grid-cols-[2fr_100px_100px_auto]">
                <select name="movement" required className={field}><option value="">Select exercise</option>{exerciseLibrary.map((name) => <option key={name}>{name}</option>)}</select>
                <input name="sets" placeholder="Sets" className={field} />
                <input name="reps" placeholder="Reps" className={field} />
                <button disabled={busy} className={saveButton}>Add exercise</button>
              </form>
            </details>
          ))}
        </div>
      </section>

      {(["NUTRITION", "HABIT"] as const).map((category, categoryIndex) => {
        const label = category === "NUTRITION" ? "Nutrition" : "Habit";
        const list = routines.filter((routine) => routine.type === category);
        return (
          <section key={category}>
            <h3 className="font-black">{categoryIndex + 2}. {label} days</h3>
            <form onSubmit={(event) => submit(event, { category, entity: "ROUTINE", action: "ADD" }, true)} className="mt-2 grid gap-2 border-y border-field-line py-3 md:grid-cols-[2fr_100px_auto]">
              <input name="name" required placeholder={`${label} day name`} className={field} />
              <input name="dayOffset" type="number" min="0" defaultValue="0" aria-label="Day offset" className={field} />
              <button disabled={busy} className="rounded-lg bg-field-forest px-3 py-2 font-bold text-white">Add day</button>
            </form>
            {category === "HABIT" && (
              <div className="mt-3 divide-y divide-[#D9D5CC]">
                {groupedHabits(list).map(({ key, label, occurrences }) => {
                  const days = new Set(occurrences.map(({ routine }) => routine.dayOffset)).size;
                  return (
                    <details key={key} className="group/habit py-1">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-md px-1 py-2 focus-visible:outline focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
                        <HabitDisclosureArrow />
                        <strong className="min-w-0 flex-1 break-words">{label}</strong>
                        <span className="shrink-0 text-xs text-field-muted">{days} scheduled {days === 1 ? "day" : "days"}</span>
                      </summary>
                      <div className="divide-y divide-[#E7E4DC] px-1 pb-2">
                        {occurrences.map(({ routine, item }) => (
                          <div key={item.id} className="py-3">
                            <p className="mb-1 text-xs font-bold text-field-muted">{habitDayLabel(routine.dayOffset)} <span className="font-normal">· {routine.name}</span></p>
                            <form aria-label={`${label} · ${habitDayLabel(routine.dayOffset)} · ${routine.name}`} onSubmit={(event) => submit(event, { category, entity: "ITEM", action: "UPDATE", targetId: item.id })} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]">
                              <input name="title" defaultValue={item.title} aria-label="Habit name" className={field} />
                              <input name="target" defaultValue={item.target || ""} aria-label="Target" className={field} />
                              <button disabled={busy} className={saveButton}>Save</button>
                              {controls(category, "ITEM", item.id)}
                            </form>
                          </div>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
            {category === "HABIT" ? (
              list.length > 0 && (
                <details className="mt-3 rounded-lg border border-field-line px-3">
                  <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-bold">Manage habit days</summary>
                  <p className="pb-2 text-sm text-field-muted">Add a habit to a day, or change the whole day. To edit an individual target, open its habit above.</p>
                  <div className="divide-y divide-[#D9D5CC]">
                    {list.map((routine) => (
                      <details key={routine.id} className="py-1">
                        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-bold">{habitDayLabel(routine.dayOffset)} · {routine.name}</summary>
                        {routine.items.length > 0 && <p className="mb-2 text-xs text-field-muted">Habit order: {routine.items.map((item) => item.title).join(" · ")}</p>}
                        <form onSubmit={(event) => submit(event, { category, entity: "ROUTINE", action: "UPDATE", targetId: routine.id })} className="grid gap-2 md:grid-cols-[2fr_100px_auto_auto]">
                          <input name="name" defaultValue={routine.name} aria-label="Habit day name" className={field} />
                          <input name="dayOffset" type="number" min="0" defaultValue={routine.dayOffset} aria-label="Day offset" className={field} />
                          <button disabled={busy} className={saveButton}>Save day</button>
                          {controls(category, "ROUTINE", routine.id)}
                        </form>
                        <form onSubmit={(event) => submit(event, { category, entity: "ITEM", action: "ADD", parentId: routine.id }, true)} className="my-2 grid gap-2 md:grid-cols-[2fr_1fr_auto]">
                          <input name="title" required aria-label="New habit" placeholder="New habit" className={field} />
                          <input name="target" aria-label="Target" placeholder="Target" className={field} />
                          <button disabled={busy} className={saveButton}>Add habit</button>
                        </form>
                      </details>
                    ))}
                  </div>
                </details>
              )
            ) : (
              <div className="divide-y divide-[#D9D5CC]">
                {list.map((routine) => (
                  <div key={routine.id} className="py-4">
                    <form onSubmit={(event) => submit(event, { category, entity: "ROUTINE", action: "UPDATE", targetId: routine.id })} className="grid gap-2 md:grid-cols-[2fr_100px_auto_auto]">
                      <input name="name" defaultValue={routine.name} aria-label={`${label} day name`} className={field} />
                      <input name="dayOffset" type="number" min="0" defaultValue={routine.dayOffset} aria-label="Day offset" className={field} />
                      <button disabled={busy} className={saveButton}>Save</button>
                      {controls(category, "ROUTINE", routine.id)}
                    </form>
                    <div className="mt-2 divide-y divide-[#E7E4DC]">
                      {routine.items.map((item) => (
                        <form key={item.id} onSubmit={(event) => submit(event, { category, entity: "ITEM", action: "UPDATE", targetId: item.id })} className="grid gap-2 py-2 md:grid-cols-[2fr_1fr_auto_auto]">
                          <input name="title" defaultValue={item.title} aria-label="Item" className={field} />
                          <input name="target" defaultValue={item.target || ""} placeholder="Target" className={field} />
                          <button disabled={busy} className={saveButton}>Save</button>
                          {controls(category, "ITEM", item.id)}
                        </form>
                      ))}
                    </div>
                    <form onSubmit={(event) => submit(event, { category, entity: "ITEM", action: "ADD", parentId: routine.id }, true)} className="mt-2 grid gap-2 md:grid-cols-[2fr_1fr_auto]">
                      <input name="title" required placeholder="New item" className={field} />
                      <input name="target" placeholder="Target" className={field} />
                      <button disabled={busy} className={saveButton}>Add item</button>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {message && <p className="text-sm font-bold text-red-700">{message}</p>}
    </section>
  );
}
