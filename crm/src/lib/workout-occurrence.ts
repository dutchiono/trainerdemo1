/** Source weekdays identify scheduled occurrences even when a workout moves.
 * Legacy weekly records have no reliable source-day identity. Only associate a
 * sole legacy record when the template has one scheduled day in that week.
 */
export function workoutSourceDay(days: readonly number[], requested?: number | null): number | null {
  const valid = [...new Set(days.filter(d => Number.isInteger(d) && d >= 1 && d <= 7))];
  return requested != null ? valid.includes(requested) ? requested : null : valid.length === 1 ? valid[0] : null;
}
export function occurrenceSession<T extends { sourceDayNumber?: number | null }>(
  sessions: readonly T[], scheduledDays: readonly number[], sourceDay: number,
): T | null {
  if (workoutSourceDay(scheduledDays, sourceDay) == null) return null;
  const explicit = sessions.find(row=>row.sourceDayNumber===sourceDay);
  if (explicit) return explicit;
  const legacy = sessions.filter(row=>row.sourceDayNumber==null);
  return workoutSourceDay(scheduledDays)===sourceDay && legacy.length===1 ? legacy[0] : null;
}
