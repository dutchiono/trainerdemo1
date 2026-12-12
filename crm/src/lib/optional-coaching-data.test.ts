import assert from "node:assert/strict";
import test from "node:test";
import { clientPortalAllowed } from "./client-portal-policy";
import { coreWorkoutSets, optionalCoachingDataEnabled, optionalWorkoutFields } from "./optional-coaching-data";

test("optional collection fails closed for missing or legacy profiles and after opting out", () => {
  assert.equal(optionalCoachingDataEnabled(undefined), false);
  assert.equal(optionalCoachingDataEnabled({}), false);
  assert.equal(optionalCoachingDataEnabled({ optionalCoachingDataOptInAt: null }), false);
  assert.equal(optionalCoachingDataEnabled({ optionalCoachingDataOptInAt: new Date() }), true);
  assert.equal(clientPortalAllowed("/api/privacy/preferences", "PUT"), true);
});

test("opt-out suppresses optional workout updates without giving nulls that erase saved history", () => {
  const existing = { notes: "previous voluntary note", painLevel: 4 };
  const next = { notes: "new note", painLevel: 9 };
  assert.deepEqual({ ...existing, ...optionalWorkoutFields(false, next) }, existing);
  assert.deepEqual(optionalWorkoutFields(true, next), next);
});

test("opt-out still records sets and ignores submitted optional RPE while retaining prior RPE", () => {
  const incoming = [
    { set: 1, load: "80", reps: "8", completed: true, rpe: "9" },
    { set: 2, load: "80", reps: "8", completed: true, rpe: "9" },
  ];
  assert.deepEqual(coreWorkoutSets(incoming, [{ set: 1, rpe: "6" }]), [
    { set: 1, load: "80", reps: "8", completed: true, rpe: "6" },
    { set: 2, load: "80", reps: "8", completed: true },
  ]);
});
