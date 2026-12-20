import assert from "node:assert/strict";
import test from "node:test";
import type { ClientSavedResult, ClientSavedSession } from "./client-experience";
import { loggedSetSummary, originalMovementAt, previousWorkoutForMovement, priorWorkoutResults, resumeExerciseIndex } from "./workout-history";

function result(values: Partial<ClientSavedResult> = {}): ClientSavedResult {
  return { exerciseId: "e1", completed: false, actualSets: "", actualReps: "", load: "", rpe: "", rir: "", notes: "", setLogs: [], plannedMovement: "Bench press", ...values };
}

function session(weekNumber: number, results: ClientSavedResult[], values: Partial<ClientSavedSession> = {}): ClientSavedSession {
  return { id: `session-${weekNumber}`, templateId: "assigned-template", weekNumber, status: "COMPLETED", startedAt: null, completedAt: null, painLevel: null, notes: "", results, ...values };
}

test("only returns the latest relevant actual for the same exercise and template, strictly before this week", () => {
  const previous = priorWorkoutResults([
    session(1, [result({ load: "80 lb", actualReps: "8" })]),
    session(2, [result({ load: "90 lb", actualReps: "6" })], { status: "IN_PROGRESS" }),
    session(3, [result({ load: "900 lb" })], { templateId: "other-template" }),
    session(3, [result({ load: "91 lb" })], { status: "SKIPPED" }),
    session(3, [result({ completed: true })]),
    session(4, [result({ load: "100 lb" })]),
  ], "assigned-template", 4);
  const last = previousWorkoutForMovement(previous.e1, " Bench   Press ");
  assert.equal(last?.weekNumber, 2);
  assert.equal(last && loggedSetSummary(last.result), "Load: 90 lb · Reps: 6");
  assert.equal(previousWorkoutForMovement(previous.e2, "Bench press"), undefined);
});

test("past swaps and weekly movement changes don't borrow a different movement's load", () => {
  const previous = priorWorkoutResults([
    session(1, [result({ load: "80 lb" })]),
    session(2, [result({ load: "30 kg", notes: "[Substituted: Dumbbell press] easier on shoulder" })]),
    session(3, [result({ load: "100 lb", plannedMovement: "Incline bench" })]),
  ], "assigned-template", 4);
  assert.equal(previousWorkoutForMovement(previous.e1, "Bench press")?.weekNumber, 1);
  const swapped = previousWorkoutForMovement(previous.e1, "dumbbell press");
  assert.equal(swapped?.weekNumber, 2);
  assert.equal(swapped?.result.notes, "easier on shoulder");
  assert.equal(previousWorkoutForMovement(previous.e1, "Incline bench")?.weekNumber, 3);
  assert.equal(previousWorkoutForMovement(previous.e1, "Overhead press"), undefined);
});

test("set-level fallback includes only actual completed sets", () => {
  assert.equal(loggedSetSummary(result({ setLogs: [
    { set: 1, load: "45", reps: "8", completed: true },
    { set: 2, load: "50", reps: "12", completed: false },
  ] })), "Load: 45 · Reps: 8");
});

test("resume skips finished exercises and opens the first partially logged or untouched exercise", () => {
  const exercises = [{ id: "e1" }, { id: "e2" }, { id: "e3" }];
  const saved = session(3, [
    result({ completed: true }),
    result({ exerciseId: "e2", setLogs: [
      { set: 1, load: "40", reps: "8", completed: true },
      { set: 2, load: "40", reps: "8", completed: false },
    ] }),
  ], { status: "IN_PROGRESS" });
  assert.equal(resumeExerciseIndex(exercises, saved), 1);
  assert.equal(resumeExerciseIndex(exercises, { ...saved, status: "COMPLETED" }), 0);
  assert.equal(resumeExerciseIndex(exercises, { ...saved, results: exercises.map(({ id }) => result({ exerciseId: id, completed: true })) }), 2);
});


test("historical movement survives direct structural replacement of the same exercise ID", () => {
  const events = [
    { createdAt: new Date("2026-10-15"), metadata: { entity: "EXERCISE", entityId: "other", before: { movement: "Other lift" } } },
    { createdAt: new Date("2026-11-01"), metadata: { entity: "EXERCISE", entityId: "e1", before: { movement: "Bench press" } } },
    { createdAt: new Date("2026-11-08"), metadata: { entity: "EXERCISE", entityId: "e1", before: { movement: "Dumbbell press" } } },
  ];
  assert.equal(originalMovementAt("e1", "Push-up", new Date("2026-10-14"), events), "Bench press");
  assert.equal(originalMovementAt("e1", "Push-up", new Date("2026-11-03"), events), "Dumbbell press");
  assert.equal(originalMovementAt("e1", "Push-up", new Date("2026-12-01"), events), "Push-up");
});

test("verified workout lineage carries loads forward without rewriting historical IDs", () => {
  const previous = priorWorkoutResults([
    session(1,[result({exerciseId:"old-e1",load:"80 lb"})],{templateId:"old-version"}),
    session(2,[result({exerciseId:"old-e1",load:"200 lb"})],{templateId:"separate-workout"}),
    session(2,[result({exerciseId:"local-e12",load:"30 lb"})],{templateId:"old-version"}),
  ],"new-version",3,{
    workouts:{"old-version":"stable-A","new-version":"stable-A","separate-workout":"stable-B"},
    exercises:{"old-e1":"stable-1","new-e1":"stable-1"},
    currentExerciseIds:["new-e1","local-e12"],
  });
  assert.equal(previousWorkoutForMovement(previous["new-e1"],"Bench press")?.result.load,"80 lb");
  assert.equal(previousWorkoutForMovement(previous["new-e1"],"Bench press")?.result.exerciseId,"old-e1");
  assert.equal(previous["local-e12"],undefined);
});
