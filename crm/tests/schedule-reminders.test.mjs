import assert from "node:assert/strict";
import test from "node:test";
import { getAthleteUpcomingSchedule } from "../src/lib/schedule-reminders.ts";

const now = new Date("2026-03-07T15:00:00.000Z");
const timeZone = "America/New_York";
const item = (id, startsAt, overrides = {}) => ({
  id,
  title: id,
  type: "SESSION",
  status: "SCHEDULED",
  startsAt: new Date(startsAt),
  updatedAt: new Date("2026-03-05T15:00:00Z"),
  ...overrides,
});
const schedule = (...events) => getAthleteUpcomingSchedule(events, now, timeZone);

test("uses elapsed hours across daylight saving and formats the organization zone", () => {
  const result = schedule(
    item("within", "2026-03-08T15:00:00Z"),
    item("outside", "2026-03-08T15:00:00.001Z"),
    item("today", "2026-03-07T16:00:00Z"),
  );
  assert.deepEqual(result.map(({ id, reminderDue }) => [id, reminderDue]), [
    ["today", true],
    ["within", true],
    ["outside", false],
  ]);
  assert.match(result[0].timeLabel, /11:00.*EST/);
  assert.match(result[1].timeLabel, /11:00.*EDT/);
});

test("omits starts at or before now, blocked time, and every non-scheduled status", () => {
  const upcoming = "2026-03-07T16:00:00Z";
  assert.deepEqual(schedule(
    item("elapsed", "2026-03-07T14:59:59.999Z"),
    item("now", now),
    item("blocked", upcoming, { type: "BLOCKED" }),
    item("cancelled", upcoming, { status: "CANCELLED" }),
    item("no-show", upcoming, { status: "NO_SHOW" }),
    item("completed", upcoming, { status: "COMPLETED" }),
  ), []);
});

test("uses only the newest revision so cancelling or rescheduling clears the old reminder", () => {
  const soon = item("session", "2026-03-07T16:00:00Z");
  const updatedAt = new Date("2026-03-07T14:55:00Z");
  const cancelled = { ...soon, updatedAt, status: "CANCELLED" };
  assert.deepEqual(schedule(cancelled, soon, soon), []);
  const later = { ...item("session", "2026-03-10T17:00:00Z"), updatedAt };
  assert.deepEqual(schedule(later, soon, soon).map(({ id, reminderDue }) => [id, reminderDue]), [
    ["session", false],
  ]);
});

test("de-duplicates event IDs before limiting without collapsing distinct same-time events", () => {
  const first = item("first", "2026-03-07T16:00:00Z");
  const second = item("second", "2026-03-07T16:00:00Z");
  const third = item("third", "2026-03-07T17:00:00Z");
  const fourth = item("fourth", "2026-03-07T18:00:00Z");
  assert.deepEqual(schedule(fourth, second, first, third, first).map(({ id }) => id), ["first", "second", "third"]);
});
