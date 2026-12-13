const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type Result = { ok: true; value: Date } | { ok: false; error: string };

/** Resolve an organization-local date/time without inheriting the browser or server timezone. */
export function resolveAppointmentTime(input: string, timeZone: string): Result {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return { ok: false, error: "Enter a valid date and time." };
  const nominal = new Date(`${input}:00.000Z`);
  if (!Number.isFinite(nominal.getTime()) || nominal.toISOString().slice(0, 16) !== input) {
    return { ok: false, error: "Enter a valid date and time." };
  }

  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone, calendar: "iso8601", numberingSystem: "latn", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  } catch {
    return { ok: false, error: "The organization timezone is invalid." };
  }
  const localIso = (date: Date) => {
    const part = Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, value]));
    return `${part.year.padStart(4, "0")}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}`;
  };

  // Sample offsets on both sides of the date to capture either side of a clock change.
  // Keep seconds so this also works for fractional-hour zones without rounding.
  const stamp = nominal.getTime();
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const probe = stamp + hours * HOUR;
    offsets.add(Date.parse(`${localIso(new Date(probe))}Z`) - probe);
  }
  const matches = [...offsets].filter(Number.isFinite)
    .map((offset) => new Date(stamp - offset))
    .filter((candidate) => localIso(candidate) === `${input}:00`);
  if (matches.length === 0) return { ok: false, error: `This time does not exist in ${timeZone} because the clocks change. Choose another time.` };
  if (matches.length > 1) return { ok: false, error: `This time occurs twice in ${timeZone} because the clocks change. Choose another time.` };
  return { ok: true, value: matches[0] };
}

export function resolveAppointmentRange(start: string, end: string, timeZone: string) {
  const startsAt = resolveAppointmentTime(start, timeZone);
  if (!startsAt.ok) return { ok: false, error: `Start: ${startsAt.error}` } as const;
  const endsAt = resolveAppointmentTime(end, timeZone);
  if (!endsAt.ok) return { ok: false, error: `End: ${endsAt.error}` } as const;
  if (endsAt.value <= startsAt.value) return { ok: false, error: "End time must be after start time." } as const;
  return { ok: true, startsAt: startsAt.value, endsAt: endsAt.value } as const;
}
