import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyCoachingPlan } from "./daily-coaching";
import { resolveAssignedRoutines } from "./assigned-routine-resolution";
import { routineScheduleNotes } from "./routine-schedule";

const item = (id: string) => ({ id, title:id, target:"1", instructions:null });
const saved = {
  HABIT: [{ id:"habit", name:"Habit", dayOffset:0, items:[{...item("steps"),type:"HABIT"}] }],
  NUTRITION: [{ id:"nutrition", name:"Nutrition", dayOffset:0, items:[{...item("meal"),type:"NUTRITION"}] }],
};
const dayLogItems = (routines: ReturnType<typeof resolveAssignedRoutines>) => dailyCoachingPlan({
  assignmentId:"plan", currentWeek:1, nutritionTargets:{}, routines,
  currentWeekSlots:[{ dayNumber:1, sourceDayNumber:null, moveMode:"WHOLE_DAY", isToday:true }],
}, null).items.map((row) => row.key);

test("last removed assigned day does not resurrect a frozen item or its log action", () => {
  for (const type of ["HABIT", "NUTRITION"] as const) {
    const rows = resolveAssignedRoutines([{...saved[type][0], type, active:false}], saved);
    assert.deepEqual(rows.map((row) => row.id), [type === "HABIT" ? "nutrition" : "habit"]);
    assert.deepEqual(dayLogItems(rows), [type === "HABIT" ? "routine:plan:meal" : "routine:plan:steps"]);
  }
});

test("a materialized kind does not hide the other kind's exact-day legacy data", () => {
  const rows = resolveAssignedRoutines([{ id:"real", name:"Custom", dayOffset:0, type:"HABIT", active:true, items:[item("read"),{...item("retired"),active:false}] }], saved);
  assert.deepEqual(dayLogItems(rows), ["routine:plan:read","routine:plan:meal"]);
});

test("empty materialized days are authoritative; never project a legacy repeat rule as one loggable day", () => {
  const rows = resolveAssignedRoutines([{ id:"empty", name:"Empty", dayOffset:0, type:"HABIT", active:true, items:[] }], {
    ...saved, NUTRITION: [{...saved.NUTRITION[0], notes:routineScheduleNotes(true,true)}],
  });
  assert.deepEqual(rows, []);
  assert.deepEqual(dayLogItems(rows), []);
  assert.deepEqual(dayLogItems(resolveAssignedRoutines([], saved)), ["routine:plan:meal","routine:plan:steps"]);
});
