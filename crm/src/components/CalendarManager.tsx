"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type EventRow = { id: string; title: string; type: string; status: string; dateKey: string; timeLabel: string; client: { firstName: string; lastName: string } | null; trainer: { name: string } | null };
type Option = { id: string; name: string };

const dayKey = (value: Date) => value.toISOString().slice(0, 10);
const formatDay = (value: Date, options: Intl.DateTimeFormatOptions) => value.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

export function CalendarManager({ weekStart, events, clients, trainers }: { weekStart: string; events: EventRow[]; clients: Option[]; trainers: Option[] }) {
  const router = useRouter();
  const start = new Date(`${weekStart}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, index) => { const day = new Date(start); day.setUTCDate(day.getUTCDate() + index); return day; });
  const [showForm, setShowForm] = useState(false);
  const [selectedDate, setSelectedDate] = useState(weekStart);
  const [error, setError] = useState("");
  const moveWeek = (offset: number) => { const value = new Date(start); value.setUTCDate(value.getUTCDate() + offset); router.push(`/calendar?week=${dayKey(value)}`); };

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date"));
    const startsAt = new Date(`${date}T${form.get("startTime")}:00`).toISOString();
    const endsAt = new Date(`${date}T${form.get("endTime")}:00`).toISOString();
    const response = await fetch("/api/calendar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: form.get("title"), clientId: form.get("clientId") || null, trainerId: form.get("trainerId") || null, type: form.get("type"), startsAt, endsAt, notes: form.get("notes") }) });
    if (!response.ok) return setError((await response.json()).error || "Could not save event");
    setShowForm(false); router.refresh();
  }

  async function changeEvent(id: string, action: "complete" | "delete") {
    const response = await fetch(`/api/calendar/${id}`, action === "delete" ? { method: "DELETE" } : { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "COMPLETED" }) });
    if (!response.ok) return setError("Could not update event");
    router.refresh();
  }

  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2"><button onClick={() => moveWeek(-7)} className="rounded-lg border border-[#ccd6cd] bg-white px-3 py-2 font-bold">Previous</button><button onClick={() => router.push("/calendar")} className="rounded-lg border border-[#ccd6cd] bg-white px-3 py-2 font-bold">Today</button><button onClick={() => moveWeek(7)} className="rounded-lg border border-[#ccd6cd] bg-white px-3 py-2 font-bold">Next</button></div><strong>{formatDay(start, { month: "long", day: "numeric" })} – {formatDay(days[6], { month: "long", day: "numeric", year: "numeric" })}</strong><button onClick={() => { setSelectedDate(weekStart); setShowForm(true); }} className="rounded-lg bg-[#172019] px-4 py-2 font-bold text-white">Add event</button></div>
    {showForm && <form onSubmit={createEvent} className="mb-5 grid gap-3 rounded-2xl border border-[#b8cbb3] bg-white p-5 md:grid-cols-3"><input name="title" required placeholder="Event title" className="rounded-lg border border-[#ccd6cd] px-3 py-2" /><input name="date" type="date" required value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="rounded-lg border border-[#ccd6cd] px-3 py-2" /><select name="type" className="rounded-lg border border-[#ccd6cd] px-3 py-2"><option value="SESSION">Session</option><option value="CONSULTATION">Consultation</option><option value="CHECK_IN">Check-in</option><option value="ROUTINE">Routine</option><option value="BLOCKED">Blocked time</option></select><select name="clientId" className="rounded-lg border border-[#ccd6cd] px-3 py-2"><option value="">No client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select><select name="trainerId" className="rounded-lg border border-[#ccd6cd] px-3 py-2"><option value="">No trainer</option>{trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}</select><div className="grid grid-cols-2 gap-2"><input name="startTime" type="time" required defaultValue="09:00" className="rounded-lg border border-[#ccd6cd] px-3 py-2" /><input name="endTime" type="time" required defaultValue="10:00" className="rounded-lg border border-[#ccd6cd] px-3 py-2" /></div><textarea name="notes" placeholder="Notes" className="rounded-lg border border-[#ccd6cd] px-3 py-2 md:col-span-2" /><div className="flex items-end gap-2"><button className="rounded-lg bg-[#172019] px-4 py-2 font-bold text-white">Save event</button><button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-[#ccd6cd] px-4 py-2 font-bold">Cancel</button></div>{error && <p className="text-sm text-red-700 md:col-span-3">{error}</p>}</form>}
    <div className="overflow-x-auto"><div className="grid min-w-[980px] grid-cols-7 gap-3">{days.map((day) => { const key = dayKey(day); const rows = events.filter((item) => item.dateKey === key); return <section key={key} className="min-h-72 rounded-2xl border border-[#dce4dc] bg-white p-3"><div className="mb-3 flex items-start justify-between border-b border-[#e5eae5] pb-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#718076]">{formatDay(day, { weekday: "short" })}</p><strong className="text-xl">{day.getUTCDate()}</strong></div><button onClick={() => { setSelectedDate(key); setShowForm(true); }} className="grid size-8 place-items-center rounded-lg border border-[#ccd6cd] font-bold">+</button></div>{rows.map((item) => <article key={item.id} className={`mb-2 rounded-lg border-l-4 p-2 ${item.status === "COMPLETED" ? "border-[#8d9990] bg-[#edf0ed] opacity-70" : "border-[#78a85a] bg-[#eef7e9]"}`}><p className="text-xs font-bold text-[#5a7450]">{item.timeLabel}</p><strong className="block text-sm">{item.title}</strong><small className="block text-[#6b756d]">{item.client ? `${item.client.firstName} ${item.client.lastName}` : item.type} · {item.trainer?.name || "Unassigned"}</small><div className="mt-2 flex gap-1">{item.status !== "COMPLETED" && <button onClick={() => changeEvent(item.id, "complete")} className="rounded border border-[#b9c7b9] px-2 py-1 text-xs">Complete</button>}<button onClick={() => changeEvent(item.id, "delete")} className="rounded border border-[#d2bcbc] px-2 py-1 text-xs text-red-700">Delete</button></div></article>)}{rows.length === 0 && <p className="text-xs text-[#869087]">No events</p>}</section>; })}</div></div>
  </>;
}
