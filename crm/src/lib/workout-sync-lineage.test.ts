import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveWorkoutLineage } from "./workout-sync-lineage";
import { materializeWorkoutCoverage, workoutDaysForWeek } from "./workout-sync-coverage";

test("lineage survives renames and order changes; copies get their own IDs", () => {
  const source = [{ id: "a", logicalId: null, exercises: [{ id: "s", logicalId: null }] }, { id: "b", logicalId: "stable-b", exercises: [] }];
  const expected = resolveWorkoutLineage(source, [{ sourceId: "stable-b", exercises: [] }, { sourceId: "a", exercises: [{ sourceId: "s" }] }, { exercises: [{}] }], "revision");
  assert.deepEqual(expected?.slice(0, 2), [{ id: "stable-b", exercises: [] }, { id: "a", exercises: ["s"] }]);
  assert.match(expected?.[2].id ?? "", /^wl_/);
  assert.notEqual(expected?.[2].id, expected?.[2].exercises[0]);
  assert.equal(resolveWorkoutLineage(source, [{ sourceId: "a", exercises: [] }, { sourceId: "a", exercises: [] }], "revision"), null);
  assert.equal(resolveWorkoutLineage(source, [{ sourceId: "stable-b", exercises: [{ sourceId: "s" }] }], "revision"), null);
  assert.equal(resolveWorkoutLineage(source, [{ sourceId: "foreign", exercises: [] }], "revision"), null);
});

test("date coverage can distinguish a midweek boundary without changing past day IDs", () => {
  const baseline = { startWeek: 1, endWeek: 3, scheduledDays: [1, 3, 5], scheduleDayCoverage: null };
  assert.deepEqual(materializeWorkoutCoverage(baseline), {"1":[1,3,5],"2":[1,3,5],"3":[1,3,5]});
  assert.deepEqual(workoutDaysForWeek({...baseline, scheduleDayCoverage: {"2":[1]}}, 2), [1]);
  assert.deepEqual(workoutDaysForWeek({...baseline, scheduleDayCoverage: {}}, 2), []);
  assert.deepEqual(workoutDaysForWeek({...baseline, scheduleDayCoverage: {"2":[3,3,7,-1]}}, 2), [3]);
});
