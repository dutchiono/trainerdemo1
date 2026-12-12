import type { Prisma } from "@/generated/prisma/client";

const dateKey = (value: Date) => value.toISOString().slice(0, 10);

export function calendarWeek(requestedKey: string | undefined, todayKey: string) {
  const parseKey = (key: string) => new Date(`${key}T00:00:00Z`);
  const requested = requestedKey && /^\d{4}-\d{2}-\d{2}$/.test(requestedKey) ? parseKey(requestedKey) : null;
  // Reject calendar overflow (such as Feb 30), not just malformed text.
  const start = requested && Number.isFinite(+requested) && dateKey(requested) === requestedKey ? requested : parseKey(todayKey);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 7);
  return { start, end };
}

/** Half-open intervals: an appointment ending at midnight doesn't occupy the next day. */
export function appointmentOccupiesDay(day: string, startDay: string, lastOccupiedDay: string) {
  return day >= startDay && day <= lastOccupiedDay;
}

/** Best-effort warning query, not a database constraint against concurrent bookings. */
export function appointmentConflictWhere(input: {
  organizationId: string;
  startsAt: Date;
  endsAt: Date;
  trainerId?: string | null;
  clientId?: string | null;
  excludeId?: string;
}): Prisma.CalendarEventWhereInput | null {
  const people: Prisma.CalendarEventWhereInput[] = [];
  if (input.trainerId) people.push({ trainerId: input.trainerId });
  if (input.clientId) people.push({ clientId: input.clientId });
  if (!people.length) return null;
  return {
    organizationId: input.organizationId,
    status: "SCHEDULED",
    startsAt: { lt: input.endsAt },
    endsAt: { gt: input.startsAt },
    ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
    OR: people,
  };
}
