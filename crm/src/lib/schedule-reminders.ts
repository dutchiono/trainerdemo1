export const SCHEDULE_REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

type CalendarItem = {
  id: string;
  title: string;
  type: string;
  status: string;
  startsAt: Date;
  updatedAt: Date;
};

/** Read-only dashboard projection of the currently assigned calendar events. */
export function getAthleteUpcomingSchedule(
  events: readonly CalendarItem[],
  now: Date,
  timeZone: string,
  limit = 3,
) {
  const nowMs = now.getTime();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const eventsById = new Map<string, CalendarItem>();
  for (const event of events) {
    const previous = eventsById.get(event.id);
    if (
      !previous ||
      event.updatedAt > previous.updatedAt ||
      (event.updatedAt.getTime() === previous.updatedAt.getTime() && event.status !== "SCHEDULED")
    ) {
      eventsById.set(event.id, event);
    }
  }

  return [...eventsById.values()]
    .filter((event) => event.status === "SCHEDULED" && event.type !== "BLOCKED" && event.startsAt.getTime() > nowMs)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((event) => ({
      id: event.id,
      title: event.title,
      type: event.type,
      timeLabel: formatter.format(event.startsAt),
      reminderDue: event.startsAt.getTime() - nowMs <= SCHEDULE_REMINDER_LEAD_MS,
    }));
}
