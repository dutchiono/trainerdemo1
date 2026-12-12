import assert from "node:assert/strict";
import test from "node:test";
import { programWeek, resolveWeekOverride, selectPhaseForWeek } from "./program-phases";

const phases = [
  { id: "start", trackKey: "STANDARD", startWeek: 1, endWeek: 4 },
  { id: "middle", trackKey: "STANDARD", startWeek: 5, endWeek: 8 },
  { id: "advanced", trackKey: "ADVANCED", startWeek: 5, endWeek: 8 },
  { id: "end", trackKey: "STANDARD", startWeek: 9, endWeek: 12 },
];

test("selects the phase covering the program week", () => {
  assert.equal(selectPhaseForWeek(phases, "STANDARD", 1)?.id, "start");
  assert.equal(selectPhaseForWeek(phases, "STANDARD", 7)?.id, "middle");
  assert.equal(selectPhaseForWeek(phases, "STANDARD", 12)?.id, "end");
});

test("prefers the athlete track and falls back to STANDARD", () => {
  assert.equal(selectPhaseForWeek(phases, "ADVANCED", 6)?.id, "advanced");
  assert.equal(selectPhaseForWeek(phases, "ADVANCED", 10)?.id, "end");
});

test("applies starting offsets without exceeding the program", () => {
  assert.equal(programWeek(1, 5, 12), 6);
  assert.equal(programWeek(11, 5, 12), 12);
});

test("returns only the selected week override", () => {
  const raw = { "2": { reps: "8" }, "3": { movement: "Front Squat", sets: "4" } };
  assert.deepEqual(resolveWeekOverride<{ movement: string; sets: string }>(raw, 3), { movement: "Front Squat", sets: "4" });
  assert.deepEqual(resolveWeekOverride(raw, 4), {});
});

 
// Daily coaching shares the same program-week and move semantics.
import { dailyCoachingPlan, latestDailyEntries, validDailyActual } from "./daily-coaching";
const dailyRoutine = { id: "habit-1", type: "HABIT", title: "Walk", target: "20 min", instructions: null };
test("daily coaching follows whole-day moves but not workout-only moves", () => {
  const plan = { assignmentId: "a", currentWeek: 2, nutritionTargets: {}, currentWeekSlots: [{ isToday: true, dayNumber: 2, sourceDayNumber: 1, moveMode: "WHOLE_DAY" }], routines: [{ dayOffset: 7, items: [dailyRoutine] }] };
  assert.equal(dailyCoachingPlan(plan, null).items[0].key, "routine:a:habit-1");
  plan.currentWeekSlots[0].moveMode = "WORKOUT_ONLY";
  assert.equal(dailyCoachingPlan(plan, null).items.length, 0);
});
test("partial nutrition targets work without an active workout program", () => {
  const result = dailyCoachingPlan(null, { waterOunces: 80 });
  assert.equal(result.items[0].target, "80 oz");
  assert.equal(validDailyActual(result.items[0], "COMPLETED", ""), false);
  assert.equal(validDailyActual(result.items[0], "COMPLETED", "60.5"), true);
  assert.equal(validDailyActual(result.items[0], "COMPLETED", "-1"), false);
  assert.equal(validDailyActual(result.items[0], "SKIPPED", "1"), false);
  assert.equal(validDailyActual(result.items[0], "SKIPPED", ""), true);
});
test("latest revisions win without deleting history", () => {
  assert.deepEqual(latestDailyEntries([{ itemKey: "a", actual: "2" }, { itemKey: "a", actual: "1" }, { itemKey: "b", actual: "3" }]).map((row) => row.actual), ["2", "3"]);
});
