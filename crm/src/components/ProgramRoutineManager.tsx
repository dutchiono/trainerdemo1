"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { routineRepeat } from "@/lib/routine-schedule";

type Item = { id: string; title: string; target: string | null; instructions: string | null };
type Routine = { id: string; programId: string | null; name: string; dayOffset: number; notes: string | null; items: Item[] };
type NutritionDefaults = { caloriesTarget?: number | null; proteinGrams?: number | null; carbsGrams?: number | null; fatGrams?: number | null; waterOunces?: number | null };
type Program = { id: string; name: string; durationWeeks: number; nutritionDefaults?: NutritionDefaults | null; routines: Routine[] };

const field = "rounded-lg border border-[#C7C0B3] bg-white px-3 py-2 text-sm";

export function ProgramRoutineManager({ type, programs }: { type: "NUTRITION" | "HABIT"; programs: Program[] }) {
  const router = useRouter();
  const [programId, setProgramId] = useState(programs[0]?.id || "");
  const [addingDay, setAddingDay] = useState(false);
  const [weekChoice, setWeekChoice] = useState("1");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = useMemo(() => programs.find((program) => program.id === programId) || programs[0], [programId, programs]);

  const everyWeek = weekChoice === "every";
  const weeks = Array.from({ length: active?.durationWeeks || 1 }, (_, i) => i + 1);

  async function send(payload: object) {
    setBusy(true); setMessage("");
    const response = await fetch("/api/program-routines", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json() as { error?: string };
    setBusy(false); setMessage(response.ok ? "Saved." : result.error || "Could not save");
    if (response.ok) router.refresh();
    return response.ok;
  }

  async function createDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const daily = data.get("day") === "daily";
    if (await send({ action: "createRoutine", programId: active?.id, type, name: data.get("name"), week: everyWeek ? Number(data.get("fromWeek")) : Number(weekChoice), day: daily ? 1 : Number(data.get("day")), everyWeek, daily })) {
      setAddingDay(false);
    }
  }

  function addItem(event: FormEvent<HTMLFormElement>, routineId: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void send({ action: "addItem", routineId, type, title: data.get("title"), target: data.get("target"), instructions: data.get("instructions") });
    event.currentTarget.reset();
  }

  function saveNutritionDefaults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const number = (key: string) => data.get(key) === "" ? null : Number(data.get(key));
    void send({ action: "setNutritionDefaults", programId: active?.id, caloriesTarget: number("caloriesTarget"), proteinGrams: number("proteinGrams"), carbsGrams: number("carbsGrams"), fatGrams: number("fatGrams"), waterOunces: number("waterOunces") });
  }

  if (!programs.length) return <p className="border-y border-[#D9D5CC] py-8 text-sm text-[#6B665E]">Create a template above first.</p>;

  return <div className="space-y-5">
    <div className="border-y border-[#D9D5CC] py-4">
      <label className="grid max-w-xl gap-1 text-xs font-black uppercase tracking-wide text-[#6B665E]">Template<select aria-label="Template" value={active?.id} onChange={(event) => { setProgramId(event.target.value); setAddingDay(false); }} className={field}>{programs.map((program) => <option key={program.id} value={program.id}>{program.name} · {program.durationWeeks} weeks</option>)}</select></label>
    </div>

    {type === "NUTRITION" && <form key={active?.id} onSubmit={saveNutritionDefaults} className="grid gap-3 border-b border-[#D9D5CC] pb-5 sm:grid-cols-5"><div className="sm:col-span-5"><h2 className="text-sm font-black">Daily nutrition targets</h2><p className="mt-1 text-sm text-[#6B665E]">Save these once. They appear in the athlete’s daily nutrition when you assign this template. You don’t need to add a program day for them. Edits apply to new assignments.</p></div>{([['caloriesTarget','Calories'],['proteinGrams','Protein (g)'],['carbsGrams','Carbs (g)'],['fatGrams','Fat (g)'],['waterOunces','Water (oz)']] as const).map(([key,label]) => <label key={key} className="grid gap-1 text-xs font-bold">{label}<input name={key} type="number" min="0" defaultValue={active?.nutritionDefaults?.[key] ?? ""} className={field} /></label>)}<div className="sm:col-span-5 flex justify-end"><button disabled={busy} className="rounded-lg bg-[#2A2926] px-4 py-2 font-black text-white">Save template targets</button></div></form>}

    <section>
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-2xl font-black">Program days</h2><p className="text-sm text-[#6B665E]">{type === "NUTRITION" ? "Optional extras, such as a meal or hydration reminder. Add them for one day or repeat them. Daily targets above do not need an extra item." : "Set one day or repeat it across the program."}</p></div>{!addingDay && <button type="button" onClick={() => { setWeekChoice("1"); setAddingDay(true); }} className="rounded-lg bg-[#2A2926] px-4 py-2.5 text-sm font-black text-white">New program day</button>}</div>
      {addingDay && <form onSubmit={createDay} className={`mt-3 grid items-end gap-2 border-y border-[#D9D5CC] py-4 ${everyWeek ? "lg:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_7rem_7rem_auto]" : "lg:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_7rem_auto]"}`}>
        <label className="grid gap-1 text-xs font-bold">Day name<input name="name" required placeholder={type === "NUTRITION" ? "Training-day nutrition" : "Daily fundamentals"} className={field} /></label>
        <label className="grid gap-1 text-xs font-bold">Week
          <select aria-label="Week" aria-describedby="routine-week-duration" value={weekChoice} onChange={(event) => setWeekChoice(event.target.value)} className={field}>
            {weeks.map((week) => <option key={week} value={week}>{week}</option>)}
            <option value="every">Every week</option>
          </select>
        </label>
        {everyWeek && <label className="grid gap-1 text-xs font-bold">From week
          <select name="fromWeek" aria-label="From week" aria-describedby="routine-week-duration" defaultValue="1" className={field}>
            {weeks.map((week) => <option key={week} value={week}>{week}</option>)}
          </select>
        </label>}
        <label className="grid gap-1 text-xs font-bold">Day<select name="day" aria-label="Day" className={field}>{[1,2,3,4,5,6,7].map((day) => <option key={day}>{day}</option>)}<option value="daily">Daily</option></select></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setAddingDay(false)} className="rounded-lg border border-[#BDB2A1] bg-white px-4 py-2 font-bold">Cancel</button><button disabled={busy} className="rounded-lg bg-[#2A2926] px-4 py-2 font-black text-white">Add day</button></div>
        <p id="routine-week-duration" className="text-xs text-[#6B665E] lg:col-span-full">
          This template has {weeks.length} {weeks.length === 1 ? "week" : "weeks"}.
          {everyWeek && " To change a recurring target mid-program, add another entry with the same item name and a later start week. Changes apply to new assignments."}
        </p>
      </form>}
    </section>

    <div className="divide-y divide-[#D9D5CC] border-y border-[#D9D5CC]">
      {active?.routines.map((routine) => {
        const week = Math.floor(routine.dayOffset / 7) + 1;
        const day = routine.dayOffset % 7 + 1;
        const repeat = routineRepeat(routine.notes);
        const weekLabel = repeat?.startsWith("weekly") ? `Every week from week ${week}` : `Week ${week}`;
        const dayLabel = repeat?.endsWith("daily") ? "Daily" : `Day ${day}`;
        return <section key={routine.id} aria-label={routine.name} className="py-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-[#6B665E]">{weekLabel} · {dayLabel}</p><h2 className="mt-1 text-xl font-black">{routine.name}</h2></div><button type="button" onClick={() => void send({ action: "deleteRoutine", id: routine.id })} className="text-sm font-bold text-red-700">Delete day</button></div>
          {routine.items.length ? <div className="mt-3 divide-y divide-[#E7E4DC]">{routine.items.map((item) => <article key={item.id} className="grid gap-1 py-3 md:grid-cols-[1fr_1fr_2fr_auto]"><strong>{item.title}</strong><span className="text-sm text-[#6B665E]">{item.target || "—"}</span><span className="text-sm text-[#6B665E]">{item.instructions || "—"}</span><button type="button" onClick={() => void send({ action: "deleteItem", id: item.id })} className="text-sm font-bold text-red-700">Remove</button></article>)}</div> : <p className="mt-3 text-sm text-[#6B665E]">{type === "NUTRITION" ? "No extra items for this day. Daily nutrition targets still apply." : "No habits yet."}</p>}
          <form onSubmit={(event) => addItem(event, routine.id)} className="mt-3 grid gap-2 rounded-xl bg-[#F1EEE7] p-3 md:grid-cols-[1fr_1fr_2fr_auto]">
            <input name="title" required aria-label={type === "NUTRITION" ? "Nutrition item" : "Habit"} placeholder={type === "NUTRITION" ? "Meal, macro, or hydration target" : "Habit"} className={field} />
            <input name="target" aria-label="Target" placeholder="Target" className={field} />
            <input name="instructions" aria-label="Instructions" placeholder="Instructions" className={field} />
            <button disabled={busy} className="rounded-lg bg-[#2A2926] px-4 py-2 font-black text-white">Add</button>
          </form>
        </section>;
      })}
      {!active?.routines.length && <p className="py-8 text-sm text-[#6B665E]">{type === "NUTRITION" ? "No extra items scheduled. You can assign this template with just daily targets." : "No program days yet. Add the first one above."}</p>}
    </div>
    {message && <p role="status" className="text-sm font-bold">{message}</p>}
  </div>;
}
