import assert from "node:assert/strict";
import test from "node:test";
import { guardMirrorDestination, matchesMirrorSnapshot, planExerciseWrites, planProgramWrites, submitMirrorBatch, type MirrorRange } from "./atomic-mirror";

const header = ["NO. ", "EXERCISE", "EXERCISE NOTES", "VIDEO LINK", "FOCUS", "ROLE", "SUBCATEGORY", "CUES", "INTENT", "DEFAULT REST", "DEFAULT INTENSITY", "DEFAULT TARGET"];
const existing = [["EXERCISE LIST"], [], header, [7, "Row", "Keep note", "old", "", "=formula()", "", "Keep cue"], [9, "Step-Up", "Duplicate one"], [10, "Step Up", "Duplicate two"], [], ["", "", "Unmatched last-row note"]];
const proposals = [[7, "Row", "Bad overwrite", "new", "Pull", "Secondary", "", "Bad cue"], [9, "Step Up", "Do not merge", "alternate"], [null, "Press", "=literal", "", "", "", "", "New cue"]];
const normalize = (name: string) => name.toLowerCase().replaceAll("-", " ");

test("exact worksheet row mapping protects existing Notes/Cues, formula and duplicate rows", () => {
  const plan = planExerciseWrites(existing, proposals, normalize);
  assert.deepEqual(plan.writes.map((x) => x.range), ["'Exercise Listing'!D4", "'Exercise Listing'!E4", "'Exercise Listing'!A9:L9"]);
  assert.equal(plan.writes[2].values[0][0], 11);
  assert.equal(plan.writes[2].values[0][2], "=literal");
  assert.equal(plan.writes[2].values[0][7], "New cue");
  assert.equal(plan.rowsWritten, 2);
  assert.equal(plan.skippedAmbiguous, 1);
});

test("training program stays in B3:L50, preserving header, formulas, and existing K cues", () => {
  const programHeader = ["DAY", "SESSION FOCUS", "MOVEMENT", "SETS", "REPS", "", "", "", "", "CUES", "INTENT"];
  const plan = planProgramWrites([programHeader, [1, "A", "Row", "=sets()", "", "", "", "", "", "existing cue"]], [programHeader, [1, "A", "Row", 3, 10, "", "", "", "", "no overwrite", "Intent"]]);
  assert.deepEqual(plan.map((x) => x.range), ["'TRAINING PROGRAM - PH1 WK1'!F3", "'TRAINING PROGRAM - PH1 WK1'!L3"]);
  assert.throws(() => planProgramWrites([["wrong"]], [programHeader]), /Movement header/);
});

test("fails closed on source destination, wrong header, stale snapshots and full catalog", () => {
  assert.throws(() => guardMirrorDestination("original", ["original"]), /separate/);
  assert.throws(() => planExerciseWrites([[], [], ["wrong"]], proposals, normalize), /header/);
  assert.throws(() => planExerciseWrites(Array.from({ length: 1000 }, (_, i) => i === 2 ? header : i === 999 ? [10, "Last"] : []), proposals, normalize), /bounds/);
  assert(matchesMirrorSnapshot(existing, structuredClone(existing)));
  assert(!matchesMirrorSnapshot(existing, [...existing, [11, "new"]]));
});

test("mock HTTP sees one RAW batch; rejection leaves both tabs unchanged, no clear or retry", async () => {
  const current = new Map<string, unknown>([["'Exercise Listing'!C4", "Keep note"], ["'Exercise Listing'!H4", "Keep cue"], ["'Exercise Listing'!D4", "old"], ["'TRAINING PROGRAM - PH1 WK1'!F3", 8]]);
  const original = [...current];
  const write: MirrorRange = { range: "'TRAINING PROGRAM - PH1 WK1'!F3", majorDimension: "ROWS", values: [[10]] };
  const plans = [...planExerciseWrites(existing, proposals, normalize).writes, write];
  let calls = 0;
  const mock: typeof fetch = Object.assign(async (...[url, init]: Parameters<typeof fetch>) => {
    calls += 1;
    assert.equal(String(url), "https://sheets.googleapis.com/v4/spreadsheets/fake-copy/values:batchUpdate");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer synthetic-only");
    const { data, valueInputOption } = JSON.parse(String(init?.body));
    assert.equal(valueInputOption, "RAW");
    const staged = new Map(current);
    for (const item of data as MirrorRange[]) {
      if (item.range.includes("Bad tab")) return new Response("secret worksheet content", { status: 400 });
      staged.set(item.range, item.values[0][0]);
    }
    for (const [range, value] of staged) current.set(range, value);
    return new Response("{}", { status: 200 });
  }, { preconnect() {} });
  await assert.rejects(submitMirrorBatch("fake-source", ["fake-source"], plans, "synthetic-only", mock), /separate/);
  await submitMirrorBatch("fake-copy", ["fake-source"], [], "synthetic-only", mock);
  assert.equal(calls, 0);
  await assert.rejects(submitMirrorBatch("fake-copy", ["fake-source"], [...plans, { ...write, range: "'Bad tab'!F3" }], "synthetic-only", mock), (error: Error) => /HTTP 400/.test(error.message) && !error.message.includes("worksheet content"));
  assert.deepEqual([...current], original);
  assert.equal(calls, 1);
  await submitMirrorBatch("fake-copy", ["fake-source"], plans, "synthetic-only", mock);
  assert.equal(calls, 2);
  assert.equal(current.get("'Exercise Listing'!C4"), "Keep note");
  assert.equal(current.get("'Exercise Listing'!H4"), "Keep cue");
  assert.equal(current.get("'Exercise Listing'!D4"), "new");
  assert.equal(current.get("'TRAINING PROGRAM - PH1 WK1'!F3"), 10);
});

test("generic catalog sync does not fill blank existing Notes or Cues", () => {
  const fixture = [[], [], header, [42, "Synthetic Row", "", "before", "", "", "", ""]];
  const plan = planExerciseWrites(fixture,
    [[99, "Synthetic Row", "unapproved note", "after", "", "", "", "unapproved cue"]], normalize);
  assert.deepEqual(plan.writes.map(({range}) => range), ["'Exercise Listing'!D4"]);
  assert.equal(plan.writes[0].values[0][0], "after");
});

test("oversized or ambiguous transport never splits, falls back, or retries", async () => {
  const range = "'Exercise Listing'!D4";
  let cards = 0;
  const mock: typeof fetch = Object.assign(async () => {
    cards += 1;
    throw new Error("synthetic response lost");
  }, { preconnect() {} });
  await assert.rejects(submitMirrorBatch("fake-copy", ["fake-original"],
    [{range, majorDimension:"ROWS", values:[["x".repeat(1_800_000)]]}], "synthetic-only", mock), /too large/);
  assert.equal(cards, 0);
  await assert.rejects(submitMirrorBatch("fake-copy", ["fake-original"],
    [{range, majorDimension:"ROWS", values:[["synthetic"]]}], "synthetic-only", mock), /response lost/);
  assert.equal(cards, 1);
});
