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
import { dailyCoachingPlan, latestDailyEntries, validDailyActual, routineItemsForDay } from "./daily-coaching";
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

test("whole-day moves do not duplicate source routines or erase rest-day habits", () => {
  const slots = [{ dayNumber: 1, sourceDayNumber: null, moveMode: "WHOLE_DAY" }, { dayNumber: 2, sourceDayNumber: 1, moveMode: "WHOLE_DAY" }];
  const routines = [{ dayOffset: 0, items: ["moved"] }, { dayOffset: 1, items: ["rest-day"] }];
  assert.deepEqual(routineItemsForDay(1, 1, slots, routines), []);
  assert.deepEqual(routineItemsForDay(1, 2, slots, routines), ["moved", "rest-day"]);
  slots[1].moveMode = "WORKOUT_ONLY";
  assert.deepEqual(routineItemsForDay(1, 1, slots, routines), ["moved"]);
  assert.deepEqual(routineItemsForDay(1, 2, slots, routines), ["rest-day"]);
});
test("history keeps separate dates for recurring targets", () => {
  assert.equal(latestDailyEntries([{ dayKey: "2026-12-11", itemKey: "water" }, { dayKey: "2026-12-10", itemKey: "water" }]).length, 2);
});

import { accessToken, tokenHash, validPassword, accessLink } from "./client-access";
import { clientPortalAllowed } from "./client-portal-policy";
test("athlete entry tokens are random, hashed, URL safe and purpose specific", () => {
  const token = accessToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token, accessToken());
  assert.match(tokenHash(token), /^[a-f0-9]{64}$/);
  assert.equal(new URL(accessLink("https://example.com", "SIGNUP", token)).pathname, "/client/verify");
  assert.equal(new URLSearchParams(new URL(accessLink("https://example.com", "RESET", token)).hash.slice(1)).get("token"), token);
  assert.equal(validPassword("long-enough-password"), true);
  assert.equal(validPassword("short"), false);
  assert.equal(validPassword("é".repeat(40)), false);
});
test("client role is denied trainer routes and APIs while keeping real coaching flows", () => {
  for (const path of ["/team", "/clients", "/workouts/programs", "/workouts/programs/x", "/api/programs", "/api/clients/x", "/api/view-mode/trainer", "/api/insights/sql"]) assert.equal(clientPortalAllowed(path, "GET"), false, path);
  for (const path of ["/dashboard", "/workouts/x", "/onboarding", "/client/login", "/api/auth/session", "/api/check-ins", "/api/daily-coaching", "/api/onboarding/billing/simulate-payment", "/api/pay/x/checkout"]) assert.equal(clientPortalAllowed(path, "GET"), true, path);
  assert.equal(clientPortalAllowed("/api/clients", "POST"), false);
  assert.equal(clientPortalAllowed("/api/clients", "GET"), false);
  assert.equal(clientPortalAllowed("/api/alerts", "GET"), false);
});
