/**
 * Assigned versions share stable source lineage but keep distinct physical IDs,
 * so a synchronized occurrence never replaces an exercise result's target.
 * NULL is the original recurring schedule. A coverage map is exact and an
 * absent week in it has no occurrences (including an explicitly empty map).
 */
export function workoutDaysForWeek<T extends { startWeek: number; endWeek: number; scheduledDays: number[]; scheduleDayCoverage?: unknown }>(row: T, week: number): number[] {
  if (week < row.startWeek || week > row.endWeek) return [];
  if (row.scheduleDayCoverage == null) return row.scheduledDays;
  if (typeof row.scheduleDayCoverage !== "object" || Array.isArray(row.scheduleDayCoverage)) return [];
  const value = (row.scheduleDayCoverage as Record<string, unknown>)[String(week)];
  return Array.isArray(value) ? [...new Set(value.filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 7 && row.scheduledDays.includes(d)))] : [];
}

export function materializeWorkoutCoverage<T extends { startWeek: number; endWeek: number; scheduledDays: number[]; scheduleDayCoverage?: unknown }>(row: T) {
  const result: Record<string, number[]> = {};
  for (let week = Math.max(1, row.startWeek); week <= Math.min(260, row.endWeek); week++) {
    const days = workoutDaysForWeek(row, week);
    if (days.length) result[String(week)] = days;
  }
  return result;
}

export function assignedWorkoutWeek<T extends { active:boolean; trackKey:string; startWeek:number; endWeek:number; scheduledDays:number[]; scheduleDayCoverage?:unknown }>(rows:T[], trackKey:string, week:number) {
  const phaseRows=rows.filter(r=>week>=r.startWeek&&week<=r.endWeek&&(r.trackKey===trackKey||r.trackKey==="STANDARD"));
  const phase=phaseRows.find(r=>r.trackKey===trackKey)??phaseRows[0];
  if(!phase) return null;
  const templates=phaseRows.flatMap(row=>{
    if(!row.active||row.trackKey!==phase.trackKey) return [];
    const scheduledDays=workoutDaysForWeek(row,week);
    return scheduledDays.length?[{...row,scheduledDays}]:[];
  });
  return {...phase,templates};
}
