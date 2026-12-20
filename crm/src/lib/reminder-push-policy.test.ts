import assert from "node:assert/strict";
import { test } from "node:test";
import { hasDueReminder, isPushEndpoint, reminderPushPayload, reminderWindow, smallJson } from "./reminder-push-policy";

const base = {
  todayKey: "2026-12-19", weekMonday: "2026-12-14", latestCheckInWeek: null,
  assigned: true, optionalCoachingEnabled: true,
  workouts: [], items: [], entries: new Map<string, string>(),
};

test("Today issues one generic nudge for assigned incomplete workouts, not empty/rest/completed/skipped sessions", () => {
  assert.equal(hasDueReminder(base), false);
  const pick = (status: string, exercises: readonly unknown[] = [{}]) =>
    hasDueReminder({ ...base, workouts: [{ status, template: { exercises } }] });
  assert.equal(pick("TODAY"), true);
  assert.equal(pick("IN_PROGRESS"), true);
  for (const status of ["COMPLETED", "SKIPPED", "MISSED", "UPCOMING", "REST"]) assert.equal(pick(status), false);
  assert.equal(pick("TODAY", []), false);
  assert.deepEqual(JSON.parse(reminderPushPayload), { type: "trainer-reminder" });
});

test("any pending habit counts dynamically; completed, skipped, and private check-ins do not", () => {
  const items = [{ key: "arbitrary-coach-habit", kind: "HABIT" }, { key: "unrelated", kind: "NUTRITION" }];
  assert.equal(hasDueReminder({ ...base, items }), true);
  assert.equal(hasDueReminder({ ...base, items, optionalCoachingEnabled: false }), false);
  assert.equal(hasDueReminder({ ...base, items, assigned: false }), false);
  assert.equal(hasDueReminder({ ...base, items, entries: new Map([[items[0].key, "COMPLETED"]]) }), false);
  assert.equal(hasDueReminder({ ...base, items, entries: new Map([[items[0].key, "SKIPPED"]]) }), false);
  assert.equal(hasDueReminder({ ...base, items, entries: new Map([[items[0].key, "PENDING"]]) }), true);
  const sunday = { ...base, todayKey: "2026-12-20" };
  assert.equal(hasDueReminder(sunday), true);
  assert.equal(hasDueReminder({ ...sunday, latestCheckInWeek: "2026-12-14" }), false);
  assert.equal(hasDueReminder({ ...sunday, optionalCoachingEnabled: false }), false);
});

test("the daily sending window is local to the device and respects DST", () => {
  assert.equal(reminderWindow(new Date("2026-12-21T00:30:00Z"), "America/New_York"), "2026-12-20");
  assert.equal(reminderWindow(new Date("2026-12-20T00:30:00Z"), "Europe/London"), null);
  assert.equal(reminderWindow(new Date("2026-07-21T01:30:00Z"), "America/New_York"), null);
  assert.equal(reminderWindow(new Date("2026-12-21T01:30:00Z"), "America/New_York"), "2026-12-20");
});

test("trusted browser push endpoint formats and bounded JSON", async () => {
  for (const endpoint of ["https://fcm.googleapis.com/fcm/send/token:legacy", "https://fcm.googleapis.com/wp/preferred_token", "https://web.push.apple.com/AB_token"]) {
    assert.equal(isPushEndpoint(endpoint), true);
  }
  for (const endpoint of ["http://fcm.googleapis.com/wp/token", "https://127.0.0.1/wp/token", "https://example.test/wp/token",
    "https://fcm.googleapis.com:443/wp/token", "https://fcm.googleapis.com/wp/token?query=1", "https://fcm.googleapis.com/other/token",
    "https://fcm.googleapis.com@example.test/wp/token", "https://web.push.apple.com.example.test/AB_token"]) {
    assert.equal(isPushEndpoint(endpoint), false);
  }
  const json = (body: string) => new Request("http://127.0.0.1/", { method: "POST", body, headers: { "content-type": "application/json" } });
  assert.deepEqual(await smallJson(json('{"ok":true}')), { ok: true });
  assert.equal(await smallJson(json(JSON.stringify("a".repeat(4096)))), null);
});
