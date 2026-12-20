import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { CalendarManager } from "@/components/CalendarManager";
import { calendarWeek } from "@/lib/calendar-week";

const utcDateKey = (value: Date) => value.toISOString().slice(0, 10);
const zonedDateKey = (value: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};

function taskOccursOn(task: { scheduledFor: Date; recurrence: string; recurrenceEnd: Date | null }, day: Date) {
  const startKey = utcDateKey(task.scheduledFor);
  const dayValue = utcDateKey(day);
  if (dayValue < startKey || (task.recurrenceEnd && dayValue > utcDateKey(task.recurrenceEnd))) return false;
  if (task.recurrence === "NONE") return dayValue === startKey;
  if (task.recurrence === "DAILY") return true;
  if (task.recurrence === "WEEKLY") return day.getUTCDay() === task.scheduledFor.getUTCDay();
  return day.getUTCDate() === task.scheduledFor.getUTCDate();
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string; scope?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const query = await searchParams;
  const organizationId = session.user.organizationId;
  const organization = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
  if (query.scope === "upcoming") {
    const events = await prisma.calendarEvent.findMany({ where: { organizationId, startsAt: { gte: new Date() }, status: "SCHEDULED" }, include: { client: { select: { id: true, firstName: true, lastName: true } }, trainer: { select: { name: true } } }, orderBy: { startsAt: "asc" } });
    return <><PageHeader eyebrow="SCHEDULE" title="Upcoming events" description="The scheduled events behind the Upcoming Events dashboard KPI." /><div className="mb-5"><Link href="/calendar" className="font-bold text-field-forest underline">Open weekly calendar</Link></div><div className="overflow-x-auto rounded-2xl border border-field-line bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-field-line bg-field-mist text-xs uppercase text-field-muted"><tr><th className="p-4">Date</th><th>Event</th><th>Client</th><th>Trainer</th><th>Type</th></tr></thead><tbody>{events.map((event) => <tr key={event.id} className="border-b border-field-line last:border-0"><td className="p-4 font-bold">{event.startsAt.toLocaleString("en-US", { timeZone: organization.timezone, dateStyle: "medium", timeStyle: "short" })}</td><td>{event.title}</td><td>{event.client ? <Link href={`/clients/${event.client.id}`} className="font-bold text-field-forest underline">{event.client.firstName} {event.client.lastName}</Link> : "—"}</td><td>{event.trainer?.name || "Unassigned"}</td><td>{event.type.replaceAll("_", " ")}</td></tr>)}</tbody></table>{!events.length && <p className="p-6 text-sm text-field-muted">No upcoming events.</p>}</div></>;
  }
  const todayKey = zonedDateKey(new Date(), organization.timezone);
  const { start, end } = calendarWeek(query.week, todayKey);
  const queryStart = new Date(start.getTime() - 86_400_000);
  const queryEnd = new Date(end.getTime() + 86_400_000);
  const [events, tasks, clients, trainers] = await Promise.all([
    prisma.calendarEvent.findMany({ where: { organizationId, startsAt: { lt: queryEnd }, endsAt: { gt: queryStart } }, include: { client: { select: { firstName: true, lastName: true } }, trainer: { select: { name: true } } }, orderBy: { startsAt: "asc" } }),
    prisma.task.findMany({ where: { organizationId, status: { not: "CANCELLED" }, scheduledFor: { lt: end }, OR: [{ recurrence: "NONE", scheduledFor: { gte: start } }, { recurrence: { not: "NONE" }, AND: [{ OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: start } }] }] }] }, include: { assignee: { select: { id: true, name: true } }, mentions: { include: { user: { select: { id: true, name: true } } } } }, orderBy: { createdAt: "asc" } }),
    prisma.client.findMany({ where: { organizationId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } }),
    prisma.user.findMany({ where: { organizationId, isActive: true, role: { in: ["OWNER", "ADMIN", "TRAINER", "ASSISTANT"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const startKey = utcDateKey(start);
  const endKey = utcDateKey(end);
  const timeField = new Intl.DateTimeFormat("en-GB", { timeZone: organization.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const visibleEvents = events.map((item) => ({
    id: item.id,
    title: item.title,
    type: item.type,
    status: item.status,
    client: item.client,
    trainer: item.trainer,
    dateKey: zonedDateKey(item.startsAt, organization.timezone),
    endDate: zonedDateKey(item.endsAt, organization.timezone),
    lastOccupiedDate: zonedDateKey(new Date(item.endsAt.getTime() - 1), organization.timezone),
    startTime: timeField.format(item.startsAt),
    endTime: timeField.format(item.endsAt),
    startLabel: item.startsAt.toLocaleTimeString("en-US", { timeZone: organization.timezone, hour: "numeric", minute: "2-digit" }),
    endLabel: item.endsAt.toLocaleTimeString("en-US", { timeZone: organization.timezone, hour: "numeric", minute: "2-digit" }),
  })).filter((item) => item.dateKey < endKey && item.lastOccupiedDate >= startKey);
  const weekDays = Array.from({ length: 7 }, (_, index) => { const day = new Date(start); day.setUTCDate(day.getUTCDate() + index); return day; });
  const visibleTasks = tasks.flatMap((task) => weekDays.filter((day) => taskOccursOn(task, day)).map((day) => ({
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    recurrence: task.recurrence,
    recurrenceEnd: task.recurrenceEnd ? utcDateKey(task.recurrenceEnd) : null,
    scheduledDate: utcDateKey(task.scheduledFor),
    dateKey: utcDateKey(day),
    assignee: task.assignee,
    mentions: task.mentions.map((mention) => mention.user),
  })));
  return <><PageHeader eyebrow="SCHEDULE" title="Coach calendar" description="Plan sessions, check-ins, blocked time, and team tasks." /><CalendarManager key={startKey} todayKey={todayKey} timeZone={organization.timezone} weekStart={startKey} events={visibleEvents} tasks={visibleTasks} clients={clients.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}` }))} trainers={trainers} /></>;
}
