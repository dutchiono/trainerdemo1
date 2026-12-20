import type { ClientSavedResult, ClientSavedSession } from "./client-experience";

export type WorkoutHistoryIdentity = { workouts:Record<string,string>;exercises:Record<string,string> };

export type PreviousWorkoutResult = { weekNumber: number; movement: string; result: ClientSavedResult };

function movementKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function splitWorkoutSubstitution(notes: string) {
  const match = notes.match(/^\[Substituted:\s*([^\]]+)\]\s*/i);
  return match
    ? { substitutedName: match[1].trim(), cleanNotes: notes.slice(match[0].length) }
    : { substitutedName: null, cleanNotes: notes };
}

export function originalMovementAt(
  exerciseId: string,
  currentMovement: string,
  loggedAt: Date,
  events: readonly { createdAt: Date; metadata: unknown }[],
) {
  for (const { createdAt, metadata } of events) {
    if (createdAt <= loggedAt || !metadata || typeof metadata !== "object") continue;
    const event = metadata as { entity?: unknown; entityId?: unknown; before?: { movement?: unknown } | null };
    if (event.entity === "EXERCISE" && event.entityId === exerciseId && typeof event.before?.movement === "string") {
      return event.before.movement;
    }
  }
  return currentMovement;
}

export function priorWorkoutResults(
  sessions: readonly ClientSavedSession[],
  templateId: string,
  weekNumber: number,
  linked?: WorkoutHistoryIdentity & { currentExerciseIds: readonly string[] },
) {
  const previous = new Map<string, Map<string, PreviousWorkoutResult>>();
  const logicalWorkout = linked?.workouts[templateId];
  const wanted=new Map(linked?.currentExerciseIds.flatMap(id=>linked.exercises[id]?[[linked.exercises[id],id] as const]:[])??[]);
  const priorSessions = sessions
    .filter((session) => (session.templateId === templateId || (logicalWorkout && linked?.workouts[session.templateId]===logicalWorkout)) && session.weekNumber < weekNumber
      && (session.status === "COMPLETED" || session.status === "IN_PROGRESS"))
    .sort((a, b) => b.weekNumber - a.weekNumber);

  for (const session of priorSessions) {
    for (const result of session.results) {
      const { substitutedName, cleanNotes } = splitWorkoutSubstitution(result.notes);
      const movement = substitutedName || result.plannedMovement;
      if (!result.exerciseId || !movement || !loggedSetSummary(result)) continue;
      const exerciseId=session.templateId===templateId?result.exerciseId:wanted.get(linked?.exercises[result.exerciseId]??"");
      if(!exerciseId) continue;
      const byMovement = previous.get(exerciseId) ?? new Map<string, PreviousWorkoutResult>();
      const key = movementKey(movement);
      if (!byMovement.has(key)) {
        byMovement.set(key, { weekNumber: session.weekNumber, movement, result: { ...result, notes: cleanNotes } });
        previous.set(exerciseId, byMovement);
      }
    }
  }
  return Object.fromEntries([...previous].map(([id, byMovement]) => [id, [...byMovement.values()]]));
}

export function previousWorkoutForMovement(results: readonly PreviousWorkoutResult[] | undefined, movement: string) {
  return results?.find((entry) => movementKey(entry.movement) === movementKey(movement));
}

export function loggedSetSummary(result: ClientSavedResult) {
  const completedSets = result.setLogs.filter((set) => set.completed);
  const load = result.load.trim() || completedSets.map((set) => set.load.trim()).filter(Boolean).join(", ");
  const reps = result.actualReps.trim() || completedSets.map((set) => set.reps.trim()).filter(Boolean).join(", ");
  return [load && `Load: ${load}`, reps && `Reps: ${reps}`].filter(Boolean).join(" · ");
}

export function resumeExerciseIndex(exercises: readonly { id: string }[], session: ClientSavedSession | null) {
  if (session?.status !== "IN_PROGRESS") return 0;
  const results = new Map(session.results.map((result) => [result.exerciseId, result]));
  const firstIncomplete = exercises.findIndex(({ id }) => {
    const result = results.get(id);
    return !result || (result.setLogs.length > 0 ? result.setLogs.some((set) => !set.completed) : !result.completed);
  });
  return firstIncomplete < 0 ? Math.max(0, exercises.length - 1) : firstIncomplete;
}
