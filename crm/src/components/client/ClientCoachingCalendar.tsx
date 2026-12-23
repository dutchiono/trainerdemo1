"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { NutritionTargets } from "@/lib/template-nutrition-targets";
import type { WeekDaySlot } from "@/lib/client-experience";
import { routineItemsForDay } from "@/lib/daily-coaching";
import { feedback } from "@/lib/tactile";
import { workoutStatusBlocksMove } from "@/lib/coaching-day-move";

type Routine = { dayOffset: number; items: { id: string; type: string; title: string; target: string | null }[] };

export function ClientCoachingCalendar({ assignmentId, weekNumber, slots, nutritionByDate, routines, routinesByDate, movableDates }: { assignmentId: string; weekNumber: number; slots: WeekDaySlot[]; nutritionByDate: Record<string, NutritionTargets>; routines: Routine[]; routinesByDate?: Record<string,Routine["items"]>; movableDates: string[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [mode, setMode] = useState<"WHOLE_DAY" | "WORKOUT_ONLY">("WHOLE_DAY");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const eligible = (slot:WeekDaySlot) => movableDates.includes(slot.dateKey) && !slot.isPast &&
    !slot.workouts.some(workout=>workoutStatusBlocksMove(workout.status) || Boolean(workout.session?.results.length || workout.session?.startedAt || workout.session?.completedAt)) &&
    new Set(slot.workouts.map(workout=>workout.sourceDayNumber)).size <= 1;
  const writable = movableDates.length > 0;
  async function move(sourceDayNumber: number, targetDate: string) {
    if (busy || !slots.some(slot=>slot.sourceDayNumber===sourceDayNumber && eligible(slot)) || !slots.some(slot=>slot.dateKey===targetDate && eligible(slot))) return;
    if (slots.some(slot=>slot.dateKey===targetDate && slot.sourceDayNumber===sourceDayNumber)) {setSelected(null);setDragging(null);return;}
    setBusy(true); setMessage("");
    try {
    const response = await fetch("/api/coaching-days/move", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assignmentId, weekNumber, sourceDayNumber, targetDate, mode }) });
    const result = await response.json() as { error?: string; swapped?: boolean };
    setSelected(null); setDragging(null);
    if (!response.ok) { setMessage(result.error || "Could not move that day"); feedback("warn"); return; }
    setMessage(result.swapped ? "Days swapped." : mode === "WHOLE_DAY" ? "Coaching day moved." : "Workout moved.");
    feedback("done"); router.refresh();
    } catch { setMessage("Could not move that day. Please try again."); feedback("warn"); } finally {setBusy(false);}
  }

  function choose(slot: WeekDaySlot) {
    if (busy || !eligible(slot)) return;
    if (selected !== null) { void move(selected, slot.dateKey); return; }
    if (slot.sourceDayNumber) { setSelected(slot.sourceDayNumber); feedback("select"); }
  }

  return <section className="rounded-3xl bg-[var(--c-surface)] p-4 shadow-[var(--c-shadow)]">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-base font-black text-[var(--c-ink)]">{writable ? "Move this week" : "This week’s schedule"}</h2><p className="mt-0.5 text-xs text-[var(--c-muted)]">{writable ? "Drag or tap a workout day and its destination. Dropping on another workout swaps them. Whole day moves routines attached to this same program; independently assigned routines stay in place." : "The schedule is read-only here."}</p></div>
      {writable && <div className="flex rounded-full bg-[var(--c-surface-muted)] p-1 text-[11px] font-bold"><button type="button" disabled={busy} onClick={() => setMode("WHOLE_DAY")} className={`rounded-full px-3 py-1.5 ${mode === "WHOLE_DAY" ? "bg-[var(--c-ink)] text-[var(--c-bg)]" : "text-[var(--c-muted)]"}`}>Whole day</button><button type="button" disabled={busy} onClick={() => setMode("WORKOUT_ONLY")} className={`rounded-full px-3 py-1.5 ${mode === "WORKOUT_ONLY" ? "bg-[var(--c-ink)] text-[var(--c-bg)]" : "text-[var(--c-muted)]"}`}>Workout only</button></div>}
    </div>
    <div className="mt-4 grid grid-cols-7 gap-1.5">
      {slots.map((slot) => {
        const movable = Boolean(slot.sourceDayNumber) && eligible(slot);
        const active = slot.sourceDayNumber !== null && (selected === slot.sourceDayNumber || dragging === slot.sourceDayNumber);
        const items = routinesByDate ? routinesByDate[slot.dateKey] ?? [] : routineItemsForDay(weekNumber, slot.dayNumber, slots, routines);
        const calories = nutritionByDate[slot.dateKey]?.caloriesTarget;
        return <button key={slot.dateKey} data-date-key={slot.dateKey} type="button" disabled={busy || !eligible(slot) || (selected===null && dragging===null && !movable)} draggable={movable} onDragStart={(event) => { if (!slot.sourceDayNumber) return; setDragging(slot.sourceDayNumber); event.dataTransfer.setData("text/coaching-day", String(slot.sourceDayNumber)); }} onDragEnd={()=>setDragging(null)} onDragOver={(event) => { if (eligible(slot)) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); const source = Number(event.dataTransfer.getData("text/coaching-day")); if (source && eligible(slot)) void move(source, slot.dateKey); setDragging(null); }} onClick={() => choose(slot)} className={`min-h-28 rounded-2xl border p-2 text-left transition ${active ? "border-[var(--c-accent)] bg-[var(--c-accent-soft)] ring-2 ring-[var(--c-accent)]/20" : slot.isToday ? "border-[var(--c-ink)] bg-[var(--c-surface-muted)]" : "border-[var(--c-border)]"} ${slot.isPast ? "opacity-55" : "hover:border-[var(--c-accent)]"}`}>
          <span className="block text-[9px] font-black uppercase text-[var(--c-muted)]">{slot.threeLetterDay}</span><strong className="num mt-0.5 block text-base text-[var(--c-ink)]">{slot.dayOfMonth}</strong>
          {slot.template ? <><span className="mt-2 block line-clamp-2 text-[10px] font-bold leading-tight text-[var(--c-ink)]">{slot.template.name}</span>{mode === "WHOLE_DAY" && items.slice(0, 2).map((item) => <span key={item.id} className="mt-1 block truncate text-[9px] text-[var(--c-muted)]">{item.type === "HABIT" ? "✓" : "•"} {item.title}</span>)}</> : <span className="mt-2 block text-[9px] text-[var(--c-muted)]">{selected !== null && !slot.isPast ? "Move here" : "Rest"}</span>}
          {mode === "WHOLE_DAY" && calories != null && <span className="mt-1 block text-[9px] text-[var(--c-muted)]">{calories} kcal</span>}
        </button>;
      })}
    </div>
    {selected !== null && <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--c-accent-soft)] px-3 py-2 text-xs font-bold text-[var(--c-accent-text)]"><span>Now choose the destination day.</span><button type="button" onClick={() => setSelected(null)}>Cancel</button></div>}
    {message && <p role="status" className="mt-3 text-sm font-bold text-[var(--c-ink)]">{message}</p>}
  </section>;
}
