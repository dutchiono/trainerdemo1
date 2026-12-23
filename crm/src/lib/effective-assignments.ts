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
