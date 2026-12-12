import { test } from "node:test";
import assert from "node:assert/strict";
import { appointmentConflictWhere, appointmentOccupiesDay, calendarWeek } from "../src/lib/calendar-week.ts";

test("week begins Monday and crosses month and year boundaries", () => {
  const { start, end } = calendarWeek("2027-01-03", "2026-12-12");
  assert.equal(start.toISOString(), "2026-12-28T00:00:00.000Z");
  assert.equal(end.toISOString(), "2027-01-04T00:00:00.000Z");
});

test("invalid day falls back to today's organization week instead of crashing", () => {
  for (const invalid of ["2026-02-30", "2026-99-00", "bad", undefined]) {
    assert.equal(calendarWeek(invalid, "2026-12-12").start.toISOString(), "2026-12-07T00:00:00.000Z");
  }
});

test("an overnight appointment occupies both days unless ending at the first midnight", () => {
  assert.equal(appointmentOccupiesDay("2026-12-14", "2026-12-13", "2026-12-14"), true);
  assert.equal(appointmentOccupiesDay("2026-12-14", "2026-12-13", "2026-12-13"), false);
  assert.equal(appointmentOccupiesDay("2026-12-12", "2026-12-13", "2026-12-14"), false);
});

test("overlap warning query ignores adjacent slots, other tenants, inactive bookings, and the appointment itself", () => {
  const startsAt = new Date("2026-12-13T15:00Z");
  const endsAt = new Date("2026-12-13T16:00Z");
  const base = { organizationId: "org", startsAt, endsAt };
  assert.equal(appointmentConflictWhere(base), null);
  assert.deepEqual(appointmentConflictWhere({ ...base, clientId: "person", trainerId: "coach", excludeId: "self" }), {
    organizationId: "org", status: "SCHEDULED", startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
    id: { not: "self" }, OR: [{ trainerId: "coach" }, { clientId: "person" }],
  });
  assert.deepEqual(appointmentConflictWhere({ ...base, trainerId: "coach" })?.OR, [{ trainerId: "coach" }]);
});
