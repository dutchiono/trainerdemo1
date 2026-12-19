import assert from "node:assert/strict";
import test from "node:test";
import { materializeRoutineSchedule, routineRepeat, routineScheduleNotes } from "./routine-schedule";

function make(id: string, week: number, day: number, everyWeek: boolean, daily: boolean, ...items: Array<[string, string]>) {
  return {
    id, name: id, dayOffset: (week - 1) * 7 + day - 1,
    notes: routineScheduleNotes(everyWeek, daily),
    items: items.map(([title, target]) => ({ title, target })),
  };
}

test("daily baselines can increase mid-program, while exact dates and single-week daily exceptions win", () => {
  const rows = materializeRoutineSchedule([
    make("baseline", 1, 1, true, true, [" Steps ", "6000"], ["Stretch", "5 min"]),
    make("phase 2", 3, 1, true, true, ["steps", "8000"]),
    make("exception week", 4, 1, false, true, ["Steps", "7000"]),
    make("exception day", 4, 2, false, false, ["STEPS", "2000"]),
  ], 4);
  const on = (dayOffset: number) => rows.filter((row) => row.dayOffset === dayOffset).flatMap((row) => row.items);
  for (let offset = 0; offset < 28; offset++) {
    const targets = on(offset).map((item) => item.target).sort();
    assert.deepEqual(targets, ["5 min", offset === 22 ? "2000" : offset >= 21 ? "7000" : offset >= 14 ? "8000" : "6000"].sort());
  }
  assert.deepEqual(on(28), []);
});

test("weekly-only days honor the start week, preserve legacy dated entries and keep deterministic ties", () => {
  const legacy = { ...make("legacy", 3, 6, false, false, ["Protein", "100 g"]), notes: "A coach's notes" };
  const rows = materializeRoutineSchedule([
    legacy,
    make("weekdays", 2, 3, true, false, ["Hydration", "50 oz"]),
    make("later saved rule", 2, 3, true, false, ["hydration", "60 oz"]),
  ], 3);
  assert.deepEqual(rows.map(({ dayOffset, items }) => [dayOffset, items[0].target]), [[9, "60 oz"], [16, "60 oz"], [19, "100 g"]]);
  assert.equal(routineRepeat(legacy.notes), null);
  assert.equal(routineRepeat("trainer:routine-repeat:v2:weekly"), null);
});
