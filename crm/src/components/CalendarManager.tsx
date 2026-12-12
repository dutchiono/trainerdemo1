"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type EventRow = { id: string; title: string; type: string; status: string; dateKey: string; endDate: string; startTime: string; endTime: string; timeLabel: string; client: { firstName: string; lastName: string } | null; trainer: { name: string } | null };
type Option = { id: string; name: string };
type TaskRow = { id: string; title: string; description: string | null; status: string; recurrence: string; recurrenceEnd: string | null; scheduledDate: string; dateKey: string; assignee: Option | null; mentions: Option[] };

const dayKey = (value: Date) => value.toISOString().slice(0, 10);
const formatDay = (value: Date, options: Intl.DateTimeFormatOptions) => value.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const inputClass = "rounded-lg border border-[#C7C0B3] bg-white px-3 py-2";

export function CalendarManager({ weekStart, events, tasks, clients, trainers, timeZone }: { weekStart: string; timeZone: string; events: EventRow[]; tasks: TaskRow[]; clients: Option[]; trainers: Option[] }) {
  const router = useRouter();
  const start = new Date(`${weekStart}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, index) => { const day = new Date(start); day.setUTCDate(day.getUTCDate() + index); return day; });
  const [formMode, setFormMode] = useState<"task" | "event" | null>(null);
  const [selectedDate, setSelectedDate] = useState(weekStart);
  const [editingEvent, setEditingEvent] = useState<EventRow | null>(null);
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const moveWeek = (offset: number) => { const value = new Date(start); value.setUTCDate(value.getUTCDate() + offset); router.push(`/calendar?week=${dayKey(value)}`); };

  function openTask(date: string, task?: TaskRow) {
    setError(""); setSelectedDate(task?.scheduledDate || date); setEditingTask(task || null);
    setMentionIds(task?.mentions.map((item) => item.id) || []); setFormMode("task");
  }

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy("task");
    const form = new FormData(event.currentTarget);
    const payload = { title: form.get("title"), description: form.get("description"), scheduledDate: form.get("scheduledDate"), recurrence: form.get("recurrence"), recurrenceEnd: form.get("recurrenceEnd") || null, assigneeId: form.get("assigneeId") || null, mentionIds, ...(editingTask ? { status: form.get("status") } : {}) };
    const response = await fetch(editingTask ? `/api/tasks/${editingTask.id}` : "/api/tasks", { method: editingTask ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    setBusy(""); if (!response.ok) return setError((await response.json()).error || "Could not save task");
    setFormMode(null); setEditingTask(null); setMentionIds([]); router.refresh();
  }

  async function updateTask(id: string, values: Record<string, unknown>) {
    setError(""); setBusy(id);
    const response = await fetch(`/api/tasks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    setBusy(""); if (!response.ok) return setError((await response.json()).error || "Could not update task"); router.refresh();
  }

  async function deleteTask(id: string) {
    setBusy(id); const response = await fetch(`/api/tasks/${id}`, { method: "DELETE" }); setBusy("");
    if (!response.ok) return setError("Could not delete task"); router.refresh();
  }

  function openAppointment(item?: EventRow) {
    setError("");
    setSelectedDate(item?.dateKey ?? weekStart);
    setEditingEvent(item ?? null);
    setFormMode("event");
    window.scrollTo({ top: 0 });
  }

  async function saveAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy("event");
    const form = new FormData(event.currentTarget);
    const start = `${form.get("date")}T${form.get("startTime")}`;
    const end = `${form.get("endDate") || form.get("date")}T${form.get("endTime")}`;
    const fields = editingEvent ? {} : {
      title: form.get("title"), clientId: form.get("clientId") || null,
      trainerId: form.get("trainerId") || null, type: form.get("type"), notes: form.get("notes"),
    };
    try {
      const response = await fetch(editingEvent ? `/api/calendar/${editingEvent.id}` : "/api/calendar", {
        method: editingEvent ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...fields, start, end }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        return setError(body?.error || "Could not save appointment");
      }
      setFormMode(null);
      setEditingEvent(null);
      if (selectedDate < weekStart || selectedDate > dayKey(days[6])) {
        router.push(`/calendar?week=${selectedDate}`);
      }
      router.refresh();
    } catch {
      setError("Could not reach the calendar. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  async function changeEvent(id: string, action: "complete" | "delete") {
    const response = await fetch(`/api/calendar/${id}`, action === "delete" ? { method: "DELETE" } : { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "COMPLETED" }) });
    if (!response.ok) return setError("Could not update appointment"); router.refresh();
  }

  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex gap-2"><button onClick={() => moveWeek(-7)} className="rounded-lg border border-[#C7C0B3] bg-white px-3 py-2 font-bold">Previous</button><button onClick={() => router.push("/calendar")} className="rounded-lg border border-[#C7C0B3] bg-white px-3 py-2 font-bold">Today</button><button onClick={() => moveWeek(7)} className="rounded-lg border border-[#C7C0B3] bg-white px-3 py-2 font-bold">Next</button></div>
      <strong>{formatDay(start, { month: "long", day: "numeric" })} – {formatDay(days[6], { month: "long", day: "numeric", year: "numeric" })}</strong>
      <div className="flex gap-2"><button onClick={() => openTask(weekStart)} className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white">New task</button><button onClick={() => openAppointment()} className="rounded-lg border border-[#BDB2A1] bg-white px-4 py-2 font-bold">Add appointment</button></div>
    </div>

    {formMode === "task" && <form onSubmit={saveTask} className="mb-5 grid gap-3 rounded-2xl border border-[#BDB2A1] bg-white p-5 md:grid-cols-3">
      <div className="md:col-span-3"><strong className="text-lg">{editingTask ? "Edit task" : "New task"}</strong><p className="text-sm text-[#6B665E]">Move it between days, repeat it, assign it, and tag teammates.</p></div>
      <input name="title" required placeholder="Task title" defaultValue={editingTask?.title || ""} className={inputClass} />
      <input name="scheduledDate" type="date" required value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className={inputClass} />
      <select name="recurrence" defaultValue={editingTask?.recurrence || "NONE"} className={inputClass}><option value="NONE">Does not repeat</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select>
      <textarea name="description" rows={3} placeholder="Description" defaultValue={editingTask?.description || ""} className={`${inputClass} md:col-span-2`} />
      <div className="grid gap-3"><label className="grid gap-1 text-xs font-bold uppercase text-[#6B665E]">Repeat until <input name="recurrenceEnd" type="date" defaultValue={editingTask?.recurrenceEnd || ""} className={inputClass} /></label><select name="assigneeId" defaultValue={editingTask?.assignee?.id || ""} className={inputClass}><option value="">Unassigned</option>{trainers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
      <fieldset className="rounded-xl border border-[#C7C0B3] p-3 md:col-span-2"><legend className="px-1 text-xs font-bold uppercase text-[#6B665E]">Tag teammates</legend><div className="flex flex-wrap gap-3">{trainers.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mentionIds.includes(person.id)} onChange={(e) => setMentionIds((current) => e.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />@{person.name}</label>)}</div></fieldset>
      {editingTask && <select name="status" defaultValue={editingTask.status} className={inputClass}><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select>}
      <div className="flex items-end gap-2"><button disabled={busy === "task"} className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white disabled:opacity-60">{busy === "task" ? "Saving…" : "Save task"}</button><button type="button" onClick={() => setFormMode(null)} className="rounded-lg border border-[#C7C0B3] px-4 py-2 font-bold">Cancel</button></div>
      {error && <p className="text-sm text-red-700 md:col-span-3">{error}</p>}
    </form>}

    {formMode === "event" && (
      <form key={editingEvent?.id ?? "new-appointment"} onSubmit={saveAppointment} className="mb-5 grid gap-3 rounded-2xl border border-[#BDB2A1] bg-white p-5 md:grid-cols-3">
        <div className="md:col-span-3">
          <strong className="text-lg">{editingEvent ? `Reschedule: ${editingEvent.title}` : "New appointment"}</strong>
          <p className="text-sm text-[#6B665E]">All times are in {timeZone}.</p>
        </div>
        {!editingEvent && <>
          <label className="grid gap-1 text-sm">Title<input name="title" required maxLength={120} className={inputClass} /></label>
          <label className="grid gap-1 text-sm">Type<select name="type" className={inputClass}><option value="SESSION">Session</option><option value="CONSULTATION">Consultation</option><option value="CHECK_IN">Check-in</option><option value="ROUTINE">Routine</option><option value="BLOCKED">Blocked time</option></select></label>
          <label className="grid gap-1 text-sm">Athlete<select name="clientId" className={inputClass}><option value="">No athlete</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Trainer<select name="trainerId" className={inputClass}><option value="">No trainer</option>{trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}</select></label>
        </>}
        <label className="grid gap-1 text-sm">Start date<input name="date" type="date" required value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">Start time<input name="startTime" type="time" required defaultValue={editingEvent?.startTime ?? "09:00"} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">End date (leave empty for same day)<input name="endDate" type="date" defaultValue={editingEvent && editingEvent.endDate !== editingEvent.dateKey ? editingEvent.endDate : ""} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">End time<input name="endTime" type="time" required defaultValue={editingEvent?.endTime ?? "10:00"} className={inputClass} /></label>
        {!editingEvent && <label className="grid gap-1 text-sm md:col-span-2">Notes<textarea name="notes" maxLength={2000} className={inputClass} /></label>}
        <div className="flex items-end gap-2">
          <button disabled={busy === "event"} className="rounded-lg bg-[#2A2926] px-4 py-2 font-bold text-white disabled:opacity-60">{busy === "event" ? "Saving…" : "Save appointment"}</button>
          <button type="button" disabled={busy === "event"} onClick={() => setFormMode(null)} className="rounded-lg border border-[#C7C0B3] px-4 py-2 font-bold">Cancel</button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 md:col-span-3">{error}</p>}
      </form>
    )}

    {error && !formMode && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
    <div className="overflow-x-auto"><div className="grid min-w-[1120px] grid-cols-7 gap-3">{days.map((day) => { const key = dayKey(day); const dayTasks = tasks.filter((item) => item.dateKey === key); const dayEvents = events.filter((item) => item.dateKey === key); return <section key={key} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const id = event.dataTransfer.getData("text/task-id"); if (id) updateTask(id, { scheduledDate: key }); }} className="min-h-80 rounded-2xl border border-[#D9D5CC] bg-white p-3"><div className="mb-3 flex items-start justify-between border-b border-[#E2DFD7] pb-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#6B665E]">{formatDay(day, { weekday: "short" })}</p><strong className="text-xl">{day.getUTCDate()}</strong></div><button onClick={() => openTask(key)} title="Add task" className="grid size-8 place-items-center rounded-lg border border-[#C7C0B3] font-bold">+</button></div>
      {dayTasks.map((item) => <article key={`${item.id}:${item.dateKey}`} draggable onDragStart={(event) => event.dataTransfer.setData("text/task-id", item.id)} className={`mb-2 cursor-grab rounded-xl border-l-4 p-2.5 active:cursor-grabbing ${item.status === "COMPLETED" ? "border-[#BDB2A1] bg-[#E7E4DC] opacity-70" : item.status === "IN_PROGRESS" ? "border-[#9C7B42] bg-[#F6F1E7]" : "border-[#2A2926] bg-[#ECE9E2]"}`}><div className="flex items-start justify-between gap-2"><strong className="block text-sm leading-tight">{item.title}</strong><span className="rounded bg-white/70 px-1.5 py-0.5 text-[9px] font-black uppercase">{item.status.replaceAll("_", " ")}</span></div>{item.description && <p className="mt-1 line-clamp-3 text-xs text-[#524E48]">{item.description}</p>}<div className="mt-2 flex flex-wrap gap-1 text-[10px] font-bold text-[#6B665E]"><span>{item.assignee?.name || "Unassigned"}</span>{item.recurrence !== "NONE" && <span>· {item.recurrence.toLowerCase()}</span>}{item.mentions.map((person) => <span key={person.id}>@{person.name}</span>)}</div><div className="mt-2 flex flex-wrap gap-1">{item.status === "TODO" && <button disabled={busy === item.id} onClick={() => updateTask(item.id, { status: "IN_PROGRESS" })} className="rounded border border-[#BDB2A1] px-2 py-1 text-[10px]">Start</button>}{item.status !== "COMPLETED" && <button disabled={busy === item.id} onClick={() => updateTask(item.id, { status: "COMPLETED" })} className="rounded border border-[#BDB2A1] px-2 py-1 text-[10px]">Complete</button>}<button onClick={() => openTask(item.scheduledDate, item)} className="rounded border border-[#BDB2A1] px-2 py-1 text-[10px]">Edit</button><button disabled={busy === item.id} onClick={() => deleteTask(item.id)} className="rounded border border-[#D5B9B5] px-2 py-1 text-[10px] text-red-700">Delete</button></div>{item.recurrence !== "NONE" && <p className="mt-1 text-[9px] text-[#6B665E]">Dragging moves the recurring series.</p>}</article>)}
      {dayEvents.map((item) => <article key={item.id} className={`mb-2 rounded-lg border-l-4 p-2 ${item.status === "COMPLETED" ? "border-[#BDB2A1] bg-[#E7E4DC] opacity-70" : "border-[#2A2926] bg-[#F6F6F2]"}`}><p className="text-xs font-bold text-[#6B665E]">{item.timeLabel} · appointment</p><strong className="block text-sm">{item.title}</strong><small className="block text-[#6B665E]">{item.client ? `${item.client.firstName} ${item.client.lastName}` : item.type} · {item.trainer?.name || "Unassigned"}</small><div className="mt-2 flex flex-wrap gap-1">{item.status === "SCHEDULED" && <button onClick={() => openAppointment(item)} className="rounded border border-[#BDB2A1] px-2 py-1 text-xs">Reschedule</button>}{item.status !== "COMPLETED" && <button onClick={() => changeEvent(item.id, "complete")} className="rounded border border-[#BDB2A1] px-2 py-1 text-xs">Complete</button>}<button onClick={() => changeEvent(item.id, "delete")} className="rounded border border-[#D5B9B5] px-2 py-1 text-xs text-red-700">Delete</button></div></article>)}
      {!dayTasks.length && !dayEvents.length && <p className="text-xs text-[#6B665E]">Drop a task here</p>}</section>; })}</div></div>
  </>;
}
