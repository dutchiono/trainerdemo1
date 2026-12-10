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
