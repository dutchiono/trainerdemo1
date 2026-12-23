import { assignmentDay, effectivePillar, sundayBasedAssignment, type AssignmentIdentity } from "./effective-assignments";
import { assignmentDayDate } from "./calendar-day-key";

/** The stored program week includes weekOffset; its wall date does not. */
export function moveDayDate(row: AssignmentIdentity, week: number, isoDay: number) {
  return assignmentDayDate(assignmentDay(row.startsOn), week - row.weekOffset, isoDay, sundayBasedAssignment(row));
}

/** Only the current owner of the workout pillar may move an occurrence on this date. */
export function ownsMovableDate<T extends AssignmentIdentity>(rows: T[], id: string, date: string, today: string) {
  return date >= today && effectivePillar(rows,"WORKOUT",date,today)?.id === id;
}

/** A skipped session is also history, even if it has no exercise results. */
export function workoutStatusBlocksMove(status: string | undefined | null) {
  return status === "COMPLETED" || status === "IN_PROGRESS" || status === "SKIPPED";
}
