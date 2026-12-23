import test from "node:test";
import assert from "node:assert/strict";
import { assignmentWeekStart, assignmentDayDate, assignmentRoutineDate, assignmentWeekNumber, assignmentEndDate } from "./calendar-day-key";

test("new and legacy assignments do not reinterpret persisted ISO workout and routine days", () => {
  assert.equal(assignmentWeekStart("2026-12-23",true),"2026-12-20");
  assert.equal(assignmentWeekStart("2026-12-23"),"2026-12-21");
  assert.equal(assignmentWeekNumber("2026-12-20","2026-12-21",true),1);
  assert.equal(assignmentWeekNumber("2026-12-20","2026-12-21"),2);
  assert.equal(assignmentDayDate("2026-12-21",1,1,true),"2026-12-21");
  assert.equal(assignmentDayDate("2026-12-20",1,7,true),"2026-12-20");
  assert.equal(assignmentDayDate("2026-12-20",2,7,true),"2026-12-27");
  assert.equal(assignmentDayDate("2026-12-21",1,7),"2026-12-27");
  assert.equal(assignmentRoutineDate("2026-12-20",6,true),"2026-12-20");
  assert.equal(assignmentRoutineDate("2026-12-20",7,true),"2026-12-28");
  assert.equal(assignmentEndDate("2026-12-20",1,true),"2026-12-26");
  assert.equal(assignmentEndDate("2026-12-21",1),"2026-12-27");
});
