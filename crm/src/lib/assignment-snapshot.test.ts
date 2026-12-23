import test from "node:test";
import assert from "node:assert/strict";
import { parseAssignmentSnapshot } from "./assignment-snapshot";

test("accepts a versioned client-program template snapshot", () => {
  const snapshot = parseAssignmentSnapshot({ version: 1, workout: { id: "workout", name: "Strength" }, nutrition: null, habits: null });
  assert.equal(snapshot?.workout?.name, "Strength");
  assert.equal(snapshot?.nutrition, null);
});

test("rejects unversioned data", () => {
  assert.equal(parseAssignmentSnapshot({ workout: { id: "workout" } }), null);
});

test("preserves explicitly Sunday-based new assignments without changing legacy snapshots", () => {
  assert.equal(parseAssignmentSnapshot({ version: 1, weekStartsSunday: true })?.weekStartsSunday, true);
  assert.equal(parseAssignmentSnapshot({ version: 1 })?.weekStartsSunday, undefined);
});
