import assert from "node:assert/strict";
import test from "node:test";
import { effectivePillar, effectivePillarThrough, pillarWeek, pillarEnd, type AssignmentIdentity } from "./effective-assignments";
const date=(key:string)=>new Date(key+"T12:00:00Z");
const row=(id:string,day:string,fields:Partial<AssignmentIdentity>={}):AssignmentIdentity=>({id,startsOn:date(day),endsOn:null,status:"ACTIVE",createdAt:date(day),weekOffset:0,workoutEnabled:true,nutritionProgramId:"food",habitProgramId:"habits",program:{durationWeeks:4},nutritionProgram:{durationWeeks:8},habitProgram:{durationWeeks:6},...fields});
test("latest started wins per pillar, upcoming does not hide other assignments, no resurrection",()=>{
  const old=row("old","2026-12-07");
  const food=row("food-next","2026-12-14",{workoutEnabled:false,habitProgramId:null,nutritionProgramId:"food2",nutritionProgram:{durationWeeks:1}});
  const workout=row("next-workout","2026-12-28",{nutritionProgramId:null,habitProgramId:null});
  const rows=[old,food,workout];
  assert.equal(effectivePillar(rows,"WORKOUT","2026-12-15")?.id,"old");
  assert.equal(effectivePillar(rows,"HABIT","2026-12-15")?.id,"old");
  assert.equal(effectivePillar(rows,"NUTRITION","2026-12-15")?.id,"food-next");
  assert.equal(effectivePillar(rows,"NUTRITION","2026-12-22"),null);
  assert.equal(effectivePillar(rows,"WORKOUT","2026-12-28")?.id,"next-workout");
  assert.equal(effectivePillar(rows,"WORKOUT","2027-02-08"),null);
});
test("new Sunday calendar does not move Monday into week two; legacy calendar stays unchanged",()=>{
  const legacy=row("old","2026-12-20");
  const modern=row("new","2026-12-20",{templateSnapshot:{version:1,weekStartsSunday:true}});
  assert.equal(pillarWeek(legacy,"2026-12-21"),2);
  assert.equal(pillarWeek(modern,"2026-12-21"),1);
  assert.equal(pillarEnd(modern,"WORKOUT"),"2027-01-16");
  const monday=row("monday","2026-12-21",{templateSnapshot:{version:1,weekStartsSunday:true}});
  assert.equal(pillarWeek(monday,"2026-12-21"),1);
});

test("sync window ends at superseding pillar; unrelated assignments do not shorten it",()=>{
  const old=row("old","2026-12-07");
  const nutrition=row("next-food","2026-12-21",{workoutEnabled:false,habitProgramId:null});
  const workout=row("next-workout","2026-12-14",{nutritionProgramId:null,habitProgramId:null});
  const rows=[old,nutrition,workout];
  assert.equal(effectivePillarThrough(rows,"old","NUTRITION","2026-12-15"),"2026-12-20");
  assert.equal(effectivePillarThrough(rows,"old","NUTRITION","2026-12-21"),null);
  assert.equal(effectivePillarThrough(rows,"old","HABIT","2026-12-15"),"2027-01-17");
  assert.equal(effectivePillarThrough(rows,"next-workout","WORKOUT","2026-12-15"),"2027-01-10");
});
