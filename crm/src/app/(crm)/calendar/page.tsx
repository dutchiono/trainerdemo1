import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { CalendarManager } from "@/components/CalendarManager";

const utcDateKey = (value: Date) => value.toISOString().slice(0, 10);
const zonedDateKey = (value: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string; scope?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const query = await searchParams;
  const organizationId = session.user.organizationId;
  const organization = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
  if (query.scope === "upcoming") {
    const events = await prisma.calendarEvent.findMany({ where: { organizationId, startsAt: { gte: new Date() }, status: "SCHEDULED" }, include: { client: { select: { id: true, firstName: true, lastName: true } }, trainer: { select: { name: true } } }, orderBy: { startsAt: "asc" } });
    return <><PageHeader eyebrow="SCHEDULE" title="Upcoming events" description="The scheduled events behind the Upcoming Events dashboard KPI." /><div className="mb-5"><Link href="/calendar" className="font-bold text-[#47742c] underline">Open weekly calendar</Link></div><div className="overflow-x-auto rounded-2xl border border-[#dce4dc] bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase text-[#69736b]"><tr><th className="p-4">Date</th><th>Event</th><th>Client</th><th>Trainer</th><th>Type</th></tr></thead><tbody>{events.map((event) => <tr key={event.id} className="border-b border-[#edf1ed] last:border-0"><td className="p-4 font-bold">{event.startsAt.toLocaleString("en-US", { timeZone: organization.timezone, dateStyle: "medium", timeStyle: "short" })}</td><td>{event.title}</td><td>{event.client ? <Link href={`/clients/${event.client.id}`} className="font-bold text-[#31551f] underline">{event.client.firstName} {event.client.lastName}</Link> : "—"}</td><td>{event.trainer?.name || "Unassigned"}</td><td>{event.type.replaceAll("_", " ")}</td></tr>)}</tbody></table>{!events.length && <p className="p-6 text-sm text-[#6b756d]">No upcoming events.</p>}</div></>;
  }
  const requestedKey = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? query.week : zonedDateKey(new Date(), organization.timezone);
  const requested = new Date(`${requestedKey}T00:00:00Z`);
  const start = new Date(requested); start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start); end.setUTCDate(end.getUTCDate() + 7);
  const queryStart = new Date(start.getTime() - 86_400_000);
  const queryEnd = new Date(end.getTime() + 86_400_000);
  const [events, clients, trainers] = await Promise.all([
    prisma.calendarEvent.findMany({ where: { organizationId, startsAt: { gte: queryStart, lt: queryEnd } }, include: { client: { select: { firstName: true, lastName: true } }, trainer: { select: { name: true } } }, orderBy: { startsAt: "asc" } }),
    prisma.client.findMany({ where: { organizationId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } }),
    prisma.user.findMany({ where: { organizationId, isActive: true, role: { in: ["OWNER", "ADMIN", "TRAINER", "ASSISTANT"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const startKey = utcDateKey(start);
  const endKey = utcDateKey(end);
  const visibleEvents = events.map((item) => ({
    id: item.id,
    title: item.title,
    type: item.type,
    status: item.status,
    client: item.client,
    trainer: item.trainer,
    dateKey: zonedDateKey(item.startsAt, organization.timezone),
    timeLabel: item.startsAt.toLocaleTimeString("en-US", { timeZone: organization.timezone, hour: "numeric", minute: "2-digit" }),
  })).filter((item) => item.dateKey >= startKey && item.dateKey < endKey);
  return <><PageHeader eyebrow="SCHEDULE" title="Calendar" description="Create sessions, assign trainers and clients, and mark work complete." /><CalendarManager weekStart={startKey} events={visibleEvents} clients={clients.map((item) => ({ id: item.id, name: `${item.firstName} ${item.lastName}` }))} trainers={trainers} /></>;
}
