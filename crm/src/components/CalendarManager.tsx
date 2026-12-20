"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { appointmentOccupiesDay } from "@/lib/calendar-week";

type EventRow = { id: string; title: string; type: string; status: string; dateKey: string; endDate: string; lastOccupiedDate: string; startTime: string; endTime: string; startLabel: string; endLabel: string; client: { firstName: string; lastName: string } | null; trainer: { name: string } | null };
type Option = { id: string; name: string };
type TaskRow = { id: string; title: string; description: string | null; status: string; recurrence: string; recurrenceEnd: string | null; scheduledDate: string; dateKey: string; assignee: Option | null; mentions: Option[] };

const dayKey = (value: Date) => value.toISOString().slice(0, 10);
const formatDay = (value: Date, options: Intl.DateTimeFormatOptions) => value.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const inputClass = "min-w-0 rounded-lg border border-field-stone bg-white px-3 py-2";
const actionClass = "inline-flex min-h-10 items-center justify-center rounded-lg border border-field-stone bg-white px-3 py-1 text-sm font-semibold disabled:opacity-60";
const eventTypes: Record<string, { label: string; color: string }> = {
  SESSION: { label: "Session", color: "border-sky-600 bg-sky-50" },
  CONSULTATION: { label: "Consultation", color: "border-sky-600 bg-sky-50" },
  CHECK_IN: { label: "Check-in", color: "border-violet-600 bg-violet-50" },
  ROUTINE: { label: "Routine", color: "border-emerald-600 bg-emerald-50" },
  BLOCKED: { label: "Blocked time", color: "border-amber-600 bg-amber-50" },
};

export function CalendarManager({ weekStart, todayKey, events, tasks, clients, trainers, timeZone }: { weekStart: string; todayKey: string; timeZone: string; events: EventRow[]; tasks: TaskRow[]; clients: Option[]; trainers: Option[] }) {
  const router = useRouter();
  const start = new Date(`${weekStart}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, index) => { const day = new Date(start); day.setUTCDate(day.getUTCDate() + index); return day; });
  const defaultDate = todayKey >= weekStart && todayKey <= dayKey(days[6]) ? todayKey : weekStart;
  const [formMode, setFormMode] = useState<"task" | "event" | null>(null);
  const [selectedDate, setSelectedDate] = useState(weekStart);
  const [editingEvent, setEditingEvent] = useState<EventRow | null>(null);
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [scheduleConflict, setScheduleConflict] = useState<string | null>(null);
  const moveWeek = (offset: number) => { const value = new Date(start); value.setUTCDate(value.getUTCDate() + offset); router.push(`/calendar?week=${dayKey(value)}`); };

  function openTask(date: string, task?: TaskRow) {
    setError(""); setSelectedDate(task?.scheduledDate || date); setEditingTask(task || null);
    setMentionIds(task?.mentions.map((item) => item.id) || []); setFormMode("task");
    window.scrollTo({ top: 0 });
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

  function openAppointment(date: string, item?: EventRow) {
    setError("");
    setScheduleConflict(null);
    setSelectedDate(item?.dateKey ?? date);
    setEditingEvent(item ?? null);
    setFormMode("event");
    window.scrollTo({ top: 0 });
  }

  async function saveAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy("event");
    const form = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const start = `${form.get("date")}T${form.get("startTime")}`;
    const end = `${form.get("endDate") || form.get("date")}T${form.get("endTime")}`;
    const fields = editingEvent ? {} : {
      title: form.get("title"), clientId: form.get("clientId") || null,
      trainerId: form.get("trainerId") || null, type: form.get("type"), notes: form.get("notes"),
    };
    const fingerprint = JSON.stringify({ ...fields, start, end });
    const allowConflict = scheduleConflict === fingerprint && submitter instanceof HTMLButtonElement && submitter.value === "allow-conflict";
    setScheduleConflict(null);
    try {
      const response = await fetch(editingEvent ? `/api/calendar/${editingEvent.id}` : "/api/calendar", {
        method: editingEvent ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...fields, start, end, allowConflict }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status === 409 && body?.code === "SCHEDULE_CONFLICT") setScheduleConflict(fingerprint);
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

  async function changeEvent(id: string, action: "complete" | "cancel" | "delete") {
    setError("");
    setBusy(id);
    try {
      const response = await fetch(`/api/calendar/${id}`, action === "delete" ? { method: "DELETE" } : { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: action === "cancel" ? "CANCELLED" : "COMPLETED" }) });
      if (!response.ok) return setError("Could not update appointment");
      router.refresh();
    } catch {
      setError("Could not reach the calendar. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  return <>
    <div className="mb-5 grid min-w-0 gap-3 rounded-2xl border border-field-line bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-field-muted">Week</p>
          <h2 className="text-lg font-bold">{formatDay(start, { month: "short", day: "numeric" })} to {formatDay(days[6], { month: "short", day: "numeric", year: "numeric" })}</h2>
          <p className="text-sm text-field-muted">Times shown in {timeZone}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => openAppointment(defaultDate)} className="min-h-10 rounded-lg bg-field-forest px-3 py-1 text-sm font-bold text-white">Add appointment</button>
          <button onClick={() => openTask(defaultDate)} className={actionClass}>New task</button>
        </div>
      </div>
      <nav aria-label="Week navigation" className="grid grid-cols-3 gap-1 sm:flex sm:gap-2">
        <button onClick={() => moveWeek(-7)} className={actionClass}>Previous</button>
        <button onClick={() => router.push("/calendar")} className={actionClass}>This week</button>
        <button onClick={() => moveWeek(7)} className={actionClass}>Next</button>
      </nav>
      <nav aria-label="Jump to a day" className="grid grid-cols-7 gap-1 lg:hidden">
        {days.map((day) => {
          const key = dayKey(day);
          return <a key={key} href={`#calendar-day-${key}`} aria-label={formatDay(day, { weekday: "long", month: "long", day: "numeric" })} aria-current={key === todayKey ? "date" : undefined} className={`flex min-h-11 flex-col items-center justify-center rounded-lg border text-xs font-semibold ${key === todayKey ? "border-emerald-700 bg-emerald-100 text-emerald-950" : "border-field-line text-field-forest"}`}>
            <span>{formatDay(day, { weekday: "short" })}</span><span>{day.getUTCDate()}</span>
          </a>;
        })}
      </nav>
    </div>

    {formMode === "task" && <form onSubmit={saveTask} className="mb-5 grid gap-3 rounded-2xl border border-field-stone bg-white p-5 md:grid-cols-3">
      <div className="md:col-span-3"><strong className="text-lg">{editingTask ? "Edit task" : "New task"}</strong><p className="text-sm text-field-muted">Move it between days, repeat it, assign it, and tag teammates.</p></div>
      <input name="title" required placeholder="Task title" defaultValue={editingTask?.title || ""} className={inputClass} />
      <input name="scheduledDate" type="date" required value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className={inputClass} />
      <select name="recurrence" defaultValue={editingTask?.recurrence || "NONE"} className={inputClass}><option value="NONE">Does not repeat</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select>
      <textarea name="description" rows={3} placeholder="Description" defaultValue={editingTask?.description || ""} className={`${inputClass} md:col-span-2`} />
      <div className="grid gap-3"><label className="grid gap-1 text-xs font-bold uppercase text-field-muted">Repeat until <input name="recurrenceEnd" type="date" defaultValue={editingTask?.recurrenceEnd || ""} className={inputClass} /></label><select name="assigneeId" defaultValue={editingTask?.assignee?.id || ""} className={inputClass}><option value="">Unassigned</option>{trainers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
      <fieldset className="rounded-xl border border-field-stone p-3 md:col-span-2"><legend className="px-1 text-xs font-bold uppercase text-field-muted">Tag teammates</legend><div className="flex flex-wrap gap-3">{trainers.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mentionIds.includes(person.id)} onChange={(e) => setMentionIds((current) => e.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />@{person.name}</label>)}</div></fieldset>
      {editingTask && <select name="status" defaultValue={editingTask.status} className={inputClass}><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select>}
      <div className="flex items-end gap-2"><button disabled={busy === "task"} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-60">{busy === "task" ? "Saving…" : "Save task"}</button><button type="button" onClick={() => setFormMode(null)} className="rounded-lg border border-field-stone px-4 py-2 font-bold">Cancel</button></div>
      {error && <p className="text-sm text-red-700 md:col-span-3">{error}</p>}
    </form>}

    {formMode === "event" && (
      <form key={editingEvent?.id ?? "new-appointment"} onSubmit={saveAppointment} onChange={() => { if (scheduleConflict) { setScheduleConflict(null); setError(""); } }} className="mb-5 grid gap-3 rounded-2xl border border-field-stone bg-white p-5 md:grid-cols-3">
        <div className="md:col-span-3">
          <strong className="text-lg">{editingEvent ? `Reschedule: ${editingEvent.title}` : "New appointment"}</strong>
          <p className="text-sm text-field-muted">All times are in {timeZone}.</p>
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
          <button disabled={busy === "event"} className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white disabled:opacity-60">{busy === "event" ? "Saving…" : "Save appointment"}</button>
          <button type="button" disabled={busy === "event"} onClick={() => setFormMode(null)} className="rounded-lg border border-field-stone px-4 py-2 font-bold">Cancel</button>
        </div>
        {error && (
          <div role="alert" className={`rounded-lg p-3 text-sm md:col-span-3 ${scheduleConflict ? "bg-amber-50 text-amber-950" : "bg-red-50 text-red-800"}`}>
            <p>{error}</p>
            {scheduleConflict && <button type="submit" value="allow-conflict" className="mt-2 min-h-10 rounded-lg border border-amber-700 px-3 py-1 font-bold">Save anyway</button>}
          </div>
        )}
      </form>
    )}

    {error && !formMode && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {days.map((day) => {
        const key = dayKey(day);
        const isToday = key === todayKey;
        const dayTasks = tasks.filter((item) => item.dateKey === key);
        const dayEvents = events.filter((item) => appointmentOccupiesDay(key, item.dateKey, item.lastOccupiedDate));
        return <section key={key} id={`calendar-day-${key}`} aria-labelledby={`calendar-heading-${key}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const id = event.dataTransfer.getData("text/task-id"); if (id) updateTask(id, { scheduledDate: key }); }} className={`min-w-0 scroll-mt-24 rounded-2xl border bg-white p-3 ${isToday ? "border-emerald-700" : "border-field-line"}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-field-line pb-2">
            <h3 id={`calendar-heading-${key}`} className="font-bold">{formatDay(day, { weekday: "long", month: "short", day: "numeric" })}{isToday && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-950">Today</span>}</h3>
            <button onClick={() => openAppointment(key)} aria-label={`Add appointment on ${formatDay(day, { weekday: "long", month: "long", day: "numeric" })}`} className={actionClass}>+ Appointment</button>
          </div>
          {dayEvents.map((item) => {
            const type = eventTypes[item.type] ?? { label: "Appointment", color: "border-stone-500 bg-stone-50" };
            const timeText = key === item.dateKey
              ? item.endDate === key ? `${item.startLabel} to ${item.endLabel}` : key === item.lastOccupiedDate ? `${item.startLabel} to midnight` : `${item.startLabel} onwards`
              : item.endDate === key ? `Continues until ${item.endLabel}` : "Continues from previous day";
            return <article key={item.id} className={`mb-2 rounded-lg border-l-4 p-2.5 ${item.status === "SCHEDULED" ? type.color : "border-stone-400 bg-stone-100"}`}>
              <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs font-bold text-field-support-ink"><span>{timeText}</span><span>{type.label}</span></p>
              <strong className="mt-1 block break-words text-sm">{item.title}</strong>
              <p className="mt-1 break-words text-xs text-field-muted">{item.client ? `${item.client.firstName} ${item.client.lastName} · ` : ""}{item.trainer?.name || "Unassigned"}</p>
              {item.status !== "SCHEDULED" && <p className="mt-1 text-xs font-semibold capitalize text-field-muted">{item.status.toLowerCase().replaceAll("_", " ")}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.status === "SCHEDULED" && <>
                  <button disabled={busy === item.id} onClick={() => openAppointment(key, item)} className={actionClass}>Reschedule</button>
                  <button disabled={busy === item.id} onClick={() => changeEvent(item.id, "complete")} className={actionClass}>Complete</button>
                  <button disabled={busy === item.id} onClick={() => changeEvent(item.id, "cancel")} className={actionClass}>Cancel</button>
                </>}
                <button disabled={busy === item.id} onClick={() => { if (window.confirm(`Delete "${item.title}" permanently?`)) void changeEvent(item.id, "delete"); }} className={`${actionClass} text-red-800`}>Delete</button>
              </div>
            </article>;
          })}
          {dayTasks.length > 0 && <h4 className="mt-3 mb-2 text-xs font-bold uppercase tracking-wide text-field-muted">Tasks</h4>}
      {dayTasks.map((item) => <article key={`${item.id}:${item.dateKey}`} draggable onDragStart={(event) => event.dataTransfer.setData("text/task-id", item.id)} className={`mb-2 cursor-grab rounded-xl border-l-4 p-2.5 active:cursor-grabbing ${item.status === "COMPLETED" ? "border-field-stone bg-field-line opacity-70" : item.status === "IN_PROGRESS" ? "border-[#9C7B42] bg-[#F6F1E7]" : "border-field-forest bg-field-surface-muted"}`}><div className="flex items-start justify-between gap-2"><strong className="block break-words text-sm leading-tight">{item.title}</strong><span className="rounded bg-white/70 px-1.5 py-0.5 text-[9px] font-black uppercase">{item.status.replaceAll("_", " ")}</span></div>{item.description && <p className="mt-1 line-clamp-3 text-xs text-field-support-ink">{item.description}</p>}<div className="mt-2 flex flex-wrap gap-1 text-[10px] font-bold text-field-muted"><span>{item.assignee?.name || "Unassigned"}</span>{item.recurrence !== "NONE" && <span>· {item.recurrence.toLowerCase()}</span>}{item.mentions.map((person) => <span key={person.id}>@{person.name}</span>)}</div><div className="mt-2 flex flex-wrap gap-1">{item.status === "TODO" && <button disabled={busy === item.id} onClick={() => updateTask(item.id, { status: "IN_PROGRESS" })} className="rounded border border-field-stone min-h-9 px-2 py-1 text-xs">Start</button>}{item.status !== "COMPLETED" && <button disabled={busy === item.id} onClick={() => updateTask(item.id, { status: "COMPLETED" })} className="rounded border border-field-stone min-h-9 px-2 py-1 text-xs">Complete</button>}<button onClick={() => openTask(item.scheduledDate, item)} className="rounded border border-field-stone min-h-9 px-2 py-1 text-xs">Edit</button><button disabled={busy === item.id} onClick={() => deleteTask(item.id)} className="rounded border border-[#D5B9B5] min-h-9 px-2 py-1 text-xs text-red-700">Delete</button></div>{item.recurrence !== "NONE" && <p className="mt-1 text-[9px] text-field-muted">Dragging moves the recurring series.</p>}</article>)}
          {!dayTasks.length && !dayEvents.length && <p className="text-sm text-field-muted">Nothing scheduled.</p>}
          <button onClick={() => openTask(key)} className="mt-2 min-h-10 rounded-lg px-2 text-sm font-semibold underline">Add task</button>
        </section>;
      })}
    </div>
  </>;
}
