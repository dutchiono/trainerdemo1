import { z } from "zod";

export const reminderPushPayload = '{"type":"trainer-reminder"}';
export const REMINDER_REQUEST_LIMIT = 4096;

export function isPushEndpoint(value: string) {
  if (value.length > 1536) return false;
  try {
    const url = new URL(value);
    if (url.href !== value || url.protocol !== "https:" || url.port ||
        url.username || url.password || url.search || url.hash) return false;
    if (url.hostname === "fcm.googleapis.com") {
      return /^\/(?:fcm\/send|wp)\/[\w:-]+$/.test(url.pathname);
    }
    return /^[a-z0-9-]+\.push\.apple\.com$/.test(url.hostname) &&
      /^\/[\w-]+$/.test(url.pathname);
  } catch { return false; }
}

export const endpointInput = z.object({ endpoint: z.string().refine(isPushEndpoint) });
export const subscriptionInput = z.object({
  timeZone: z.string().min(1).max(80).refine((value) => {
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; }
    catch { return false; }
  }),
  subscription: endpointInput.extend({
    keys: z.object({ p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }),
  }),
});

export function reminderWindow(now: Date, timeZone: string): string | null {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  // Allow the timer to recover brief downtime, but never send a backlog overnight.
  const hour = Number(parts.hour);
  return hour >= 18 && hour < 21 ? `${parts.year}-${parts.month}-${parts.day}` : null;
}

type WorkoutCandidate = { status: string; template: { exercises: readonly unknown[] } };
type RoutineCandidate = { key: string; kind: string };

export function dueReminderItems<W extends WorkoutCandidate, I extends RoutineCandidate>(input: {
  todayKey: string;
  weekMonday: string;
  latestCheckInWeek: string | null;
  assigned: boolean;
  optionalCoachingEnabled: boolean;
  workouts: readonly W[];
  items: readonly I[];
  entries: ReadonlyMap<string, string>;
}) {
  const { todayKey, weekMonday, latestCheckInWeek, assigned, optionalCoachingEnabled, workouts, items, entries } = input;
  return {
    workouts: assigned ? workouts.filter(({ status, template }) =>
      (status === "TODAY" || status === "IN_PROGRESS") && template.exercises.length > 0) : [],
    habits: assigned && optionalCoachingEnabled ? items.filter(({ key, kind }) =>
      kind === "HABIT" && (!entries.has(key) || entries.get(key) === "PENDING")) : [],
    // Preserve the existing athlete dashboard's Sunday check-in policy.
    checkIn: optionalCoachingEnabled && new Date(todayKey + "T12:00:00Z").getUTCDay() === 0 &&
      (!latestCheckInWeek || latestCheckInWeek < weekMonday),
  };
}

export function hasDueReminder(input: Parameters<typeof dueReminderItems>[0]) {
  const { workouts, habits, checkIn } = dueReminderItems(input);
  return workouts.length > 0 || habits.length > 0 || checkIn;
}

export async function smallJson(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json" || !request.body) return null;
  const reader = request.body.getReader();
  let size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let chunks = "";
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > REMINDER_REQUEST_LIMIT) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      chunks += decoder.decode(result.value, { stream: true });
    }
    return JSON.parse(chunks + decoder.decode());
  } catch { return null; }
  finally { reader.releaseLock(); }
}
