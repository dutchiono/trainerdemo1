export function isoDayOfWeek(dateKey: string) {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day; // 1 = Mon .. 7 = Sun
}

export function mondayOfWeek(dateKey: string) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const diff = isoDayOfWeek(dateKey) - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Keep ISO template days (Monday=1, Sunday=7). New assignments use
 * Sunday–Saturday calendar weeks; historic assignments retain their anchor. */
export function sundayOfWeek(dateKey: string) {
  return addDays(dateKey, -(isoDayOfWeek(dateKey) % 7));
}

export function assignmentWeekStart(dateKey: string, sundayBased = false) {
  return sundayBased ? sundayOfWeek(dateKey) : mondayOfWeek(dateKey);
}

export function assignmentDayDate(startKey: string, week: number, isoDay: number, sundayBased = false) {
  return addDays(assignmentWeekStart(startKey, sundayBased), (week - 1) * 7 + (sundayBased ? isoDay % 7 : isoDay - 1));
}

/** Routine offsets remain ISO day-ordered; their date depends on the saved policy. */
export function assignmentRoutineDate(startKey: string, dayOffset: number, sundayBased = false) {
  return assignmentDayDate(startKey, Math.floor(dayOffset / 7) + 1, dayOffset % 7 + 1, sundayBased);
}

export function assignmentWeekNumber(startKey: string, targetKey: string, sundayBased = false) {
  const a = Date.parse(assignmentWeekStart(startKey, sundayBased) + "T12:00:00Z");
  const b = Date.parse(assignmentWeekStart(targetKey, sundayBased) + "T12:00:00Z");
  return Math.floor((b - a) / (7 * 86400000)) + 1;
}

export function assignmentEndDate(startKey: string, weeks: number, sundayBased = false) {
  return addDays(assignmentWeekStart(startKey, sundayBased), weeks * 7 - 1);
}
