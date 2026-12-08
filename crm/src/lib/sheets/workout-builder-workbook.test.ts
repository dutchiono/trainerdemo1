import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkoutBuilderExercises, parseWorkoutBuilderSession } from "./workout-builder-workbook";

test("parses Jon's exercise library without treating helper formulas as source fields", () => {
  const rows = [
    ["Exercise", "Role", "Focus", "Subcategory", "Equipment", "Notes / cues", "Slot (auto)"],
    ["Bench Press", "Primary", "Push", "Horizontal Push", "Barbell", "Keep feet planted", "Primary"],
  ];
  assert.deepEqual(parseWorkoutBuilderExercises(rows), [{
    name: "Bench Press",
    role: "Primary",
    focus: "Push",
    subcategory: "Horizontal Push",
    equipment: "Barbell",
    notes: "Keep feet planted",
  }]);
});

test("parses a session and preserves load and RPE in the exercise target", () => {
  const rows = [
    ["", "Session 1"],
    ["", "FOCUS", "Push", "", "WEEK / BLOCK", "Week 2"],
    ["", "Slot", "Exercise", "Role", "Subcategory", "Equipment", "Sets", "Reps", "Load (lb)", "RPE", "Rest", "Notes", "Done"],
    ["", "Primary", "Bench Press", "Primary", "Horizontal Push", "Barbell", 4, 5, 185, 8, "120 sec", "Pause on chest", "No"],
  ];
  assert.deepEqual(parseWorkoutBuilderSession("Session 1", rows), {
    name: "Session 1",
    focus: "Push",
    weekBlock: "Week 2",
    bodyWeight: "",
    notes: "",
    exercises: [{ movement: "Bench Press", sets: "4", reps: "5", target: "Load 185 lb · RPE 8", rest: "120 sec", notes: "Pause on chest" }],
  });
});

