import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAppointmentRange, resolveAppointmentTime } from "../src/lib/appointment-time.ts";

test("organization timezone controls UTC conversion, including local midnight", () => {
  for (const [input, zone, expected] of [
    ["2026-12-14T09:00", "America/New_York", "2026-12-14T14:00:00.000Z"],
    ["2026-07-14T09:00", "America/New_York", "2026-07-14T13:00:00.000Z"],
    ["2026-07-14T00:00", "Asia/Kathmandu", "2026-07-13T18:15:00.000Z"],
    ["2026-07-14T23:30", "Pacific/Kiritimati", "2026-07-14T09:30:00.000Z"],
  ]) {
    assert.deepEqual(resolveAppointmentTime(input, zone), { ok: true, value: new Date(expected) });
  }
});

test("rejects both US clock-change ambiguity and non-hour clock-change ambiguity", () => {
  for (const [input, zone, reason] of [
    ["2026-03-08T02:30", "America/New_York", /does not exist/],
    ["2026-11-01T01:30", "America/New_York", /occurs twice/],
    ["2026-04-05T01:45", "Australia/Lord_Howe", /occurs twice/],
    ["2026-10-04T02:15", "Australia/Lord_Howe", /does not exist/],
  ]) {
    const result = resolveAppointmentTime(input, zone);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, reason);
  }
});

test("rejects malformed dates, normalized times and invalid timezone", () => {
  for (const input of ["2026-02-29T09:00", "2026-06-15T24:00", "2026-06-15T08:00Z", "2026-6-15T08:00"]) {
    assert.equal(resolveAppointmentTime(input, "UTC").ok, false);
  }
  assert.equal(resolveAppointmentTime("2026-01-01T09:00", "Not/A_Timezone").ok, false);
});

test("supports an overnight appointment and keeps exact instants across DST", () => {
  assert.deepEqual(resolveAppointmentRange("2026-03-07T23:30", "2026-03-08T03:30", "America/New_York"), {
    ok: true,
    startsAt: new Date("2026-03-08T04:30:00Z"),
    endsAt: new Date("2026-03-08T07:30:00Z"),
  });
  assert.equal(resolveAppointmentRange("2026-03-07T23:30", "2026-03-07T03:30", "America/New_York").ok, false);
  assert.equal(resolveAppointmentRange("2026-03-07T23:30", "2026-03-07T23:30", "America/New_York").ok, false);
});
