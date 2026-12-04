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
