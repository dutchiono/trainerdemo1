import { addDays, assignmentWeekStart, assignmentWeekNumber } from "./calendar-day-key";
import { parseAssignmentSnapshot } from "./assignment-snapshot";

export type AssignmentPillar = "WORKOUT" | "NUTRITION" | "HABIT";
export const assignmentPillars = ["WORKOUT", "NUTRITION", "HABIT"] as const;
export type AssignmentIdentity = {
  id: string; startsOn: Date; endsOn: Date | null; status: string; createdAt: Date;
  workoutEnabled: boolean; nutritionProgramId: string | null; habitProgramId: string | null;
  weekOffset: number; templateSnapshot?: unknown; program: { durationWeeks: number | null };
  nutritionProgram?: { durationWeeks: number | null } | null;
  habitProgram?: { durationWeeks: number | null } | null;
};
export const assignmentDay = (value: Date) => value.toISOString().slice(0, 10);
export function includesPillar(row: Pick<AssignmentIdentity, "workoutEnabled" | "nutritionProgramId" | "habitProgramId" | "templateSnapshot">, pillar: AssignmentPillar) {
  const snapshot = parseAssignmentSnapshot(row.templateSnapshot);
  return pillar === "WORKOUT" ? row.workoutEnabled : pillar === "NUTRITION" ? Boolean(row.nutritionProgramId || snapshot?.nutrition) : Boolean(row.habitProgramId || snapshot?.habits);
}
export function pillarDuration(row: AssignmentIdentity, pillar: AssignmentPillar) {
  const snapshot = parseAssignmentSnapshot(row.templateSnapshot);
  const weeks = pillar === "WORKOUT" ? snapshot?.workout?.durationWeeks ?? row.program.durationWeeks
    : pillar === "NUTRITION" ? snapshot?.nutrition?.durationWeeks ?? row.nutritionProgram?.durationWeeks ?? row.program.durationWeeks
    : snapshot?.habits?.durationWeeks ?? row.habitProgram?.durationWeeks ?? row.program.durationWeeks;
  return Math.max(1, Math.min(260, weeks || 1));
}
export function sundayBasedAssignment(row: Pick<AssignmentIdentity,"templateSnapshot">) { return parseAssignmentSnapshot(row.templateSnapshot)?.weekStartsSunday === true; }
export function pillarEnd(row: AssignmentIdentity, pillar: AssignmentPillar) {
  const naturalEnd = addDays(assignmentWeekStart(assignmentDay(row.startsOn),sundayBasedAssignment(row)), (pillarDuration(row, pillar) - row.weekOffset) * 7 - 1);
  const explicitEnd = row.endsOn && assignmentDay(row.endsOn);
  return explicitEnd && explicitEnd < naturalEnd ? explicitEnd : naturalEnd;
}
export function pillarWeek(row: AssignmentIdentity, day: string) {
  return assignmentWeekNumber(assignmentDay(row.startsOn),day,sundayBasedAssignment(row)) + row.weekOffset;
}
// The most recently started assignment owns only the pillars it includes.
// Do not resurrect a superseded template when a newer assignment ends.
// Stable creation/id ordering also gives deterministic behavior for legacy ties.
export function latestPillar<T extends AssignmentIdentity>(rows: T[], pillar: AssignmentPillar, day: string) {
  return rows.filter(row => includesPillar(row, pillar) && assignmentDay(row.startsOn) <= day && !(row.status !== "ACTIVE" && row.endsOn && assignmentDay(row.endsOn) < assignmentDay(row.startsOn)))
    .sort((a,b) => b.startsOn.valueOf()-a.startsOn.valueOf() || b.createdAt.valueOf()-a.createdAt.valueOf() || b.id.localeCompare(a.id))[0] ?? null;
}
export function effectivePillar<T extends AssignmentIdentity>(rows: T[], pillar: AssignmentPillar, day: string, today = day) {
  const row = latestPillar(rows, pillar, day);
  if (!row || day > pillarEnd(row,pillar)) return null;
  if (row.status !== "ACTIVE" && !(day < today && row.endsOn && day < assignmentDay(row.endsOn))) return null;
  return row;
}

/** Shared lightweight selection for consumers that need the effective dates only. */
export const effectiveAssignmentSelect = {
  id: true, startsOn: true, endsOn: true, status: true, createdAt: true, weekOffset: true,
  workoutEnabled: true, nutritionProgramId: true, habitProgramId: true, templateSnapshot: true,
  program: { select: { durationWeeks: true } },
  nutritionProgram: { select: { durationWeeks: true } },
  habitProgram: { select: { durationWeeks: true } },
} as const;

/** The writable future window of a linked template ends before the next
 * assignment for this pillar. Never mutate the prior plan beyond that date. */
export function effectivePillarThrough<T extends AssignmentIdentity>(rows: T[], id: string, pillar: AssignmentPillar, from: string) {
  const active = effectivePillar(rows, pillar, from);
  if (!active || active.id !== id) return null;
  const next = [...new Set(rows.filter(row => includesPillar(row,pillar)).map(row => assignmentDay(row.startsOn)).filter(day => day > from))]
    .sort().find(day => latestPillar(rows,pillar,day)?.id !== id);
  const end = pillarEnd(active,pillar);
  return next && addDays(next,-1) < end ? addDays(next,-1) : end;
}

/** Presentation state must reflect real date ownership; ACTIVE is a stored
 * lifecycle flag and alone does not mean that an athlete sees this program. */
export function assignmentDisplayState<T extends AssignmentIdentity>(row: T, siblings: T[], today: string) {
  const labels = {WORKOUT:"Workout",NUTRITION:"Nutrition",HABIT:"Habit"} as const;
  const states = assignmentPillars.filter(pillar=>includesPillar(row,pillar)).map(pillar=>{
    const state = row.status === "COMPLETED" ? "Completed"
      : row.status === "CANCELLED" ? "Cancelled"
      : pillarEnd(row,pillar) < assignmentDay(row.startsOn) ? "Ended"
      : assignmentDay(row.startsOn)>today ? "Upcoming"
      : effectivePillar(siblings,pillar,today)?.id===row.id ? "Current"
      : latestPillar(siblings,pillar,today)?.id!==row.id ? "Replaced" : "Ended";
    return {pillar,state};
  });
  const label = row.status === "COMPLETED" ? "Completed" : row.status === "CANCELLED" ? "Cancelled"
    : states.some(x=>x.state==="Current") ? "Current" : states.some(x=>x.state==="Upcoming") ? "Upcoming" : "Past program";
  return { label, detail: states.map(x=>labels[x.pillar]+": "+x.state.toLowerCase()).join(" · ") };
}
