import test from "node:test";
import assert from "node:assert/strict";
import { planTemplateAdditions, type AdditionKind } from "./template-additions";
import { routineScheduleNotes } from "./routine-schedule";

const item=(id:string,title:string)=>({id,title,target:"10",instructions:null,mediaUrl:null,sortOrder:0,type:"HABIT"});
function fixture() {
  const type:AdditionKind="HABIT";
  return {
    templates:[{type,durationWeeks:2,rules:[
      {id:"baseline",name:"Baseline",dayOffset:0,notes:routineScheduleNotes(true,true),items:[item("walk","Steps"),item("new","Hydration break")]},
      {id:"exception",name:"Exception",dayOffset:8,notes:null,items:[item("special","Hydration break")]},
    ]}],
    fromDate:"2026-12-09",
    monday:"2026-12-07",
    startsOn:"2026-12-07",
    endsOn:"2026-12-20",
    knownItemIds:new Set<string>(),
    occupied:[] as {type:AdditionKind;dayOffset:number;title:string}[],
    protectedDates:new Set<string>(),
    wholeDayMoves:new Map<number,string>(),
    sourceDayVetoes:new Set<string>(),
  };
}

test("editor save applies only the reviewed stable item and retains exact-day precedence",()=>{
  const plan=planTemplateAdditions({...fixture(),onlyItemId:"new"});
  assert.ok(plan.additions.length>0);
  assert.deepEqual(new Set(plan.additions.map(x=>x.id)),new Set(["new"]));
  assert.equal(plan.additions.some(x=>x.date==="2026-12-15"),false);
  assert.equal(plan.additions.some(x=>x.date<"2026-12-09"),false);
});

test("editor save cannot resurrect a previously applied or removed stable item",()=>{
  const plan=planTemplateAdditions({...fixture(),onlyItemId:"new",knownItemIds:new Set(["new"])});
  assert.equal(plan.additions.length,0);
  assert.ok(plan.skips.some(x=>x.reason==="alreadyAssigned"));
});

test("shared planner keeps client-specific slots, logged dates and moved days intact",()=>{
  const plan=planTemplateAdditions({...fixture(),onlyItemId:"new",
    protectedDates:new Set(["2026-12-10"]),
    wholeDayMoves:new Map([[4,"2026-12-12"]]),
    occupied:[{type:"HABIT",dayOffset:6,title:" Hydration  Break "}],
    sourceDayVetoes:new Set([JSON.stringify(["HABIT","baseline",7])]),
  });
  assert.equal(plan.additions.some(x=>x.dayOffset===3||x.dayOffset===4||x.dayOffset===6||x.dayOffset===7),false);
  assert.ok(["protectedDate","existingTarget","changedSchedule"].every(r=>plan.skips.some(x=>x.reason===r)));
});

test("Sunday-based additions use actual dates while preserving ISO day offsets and logged Sunday", () => {
  const plan=planTemplateAdditions({...fixture(), onlyItemId:"new", monday:"2026-12-20", weekStartsSunday:true,
    startsOn:"2026-12-20", fromDate:"2026-12-20", endsOn:"2027-01-02", protectedDates:new Set(["2026-12-20"])});
  assert.equal(plan.additions.some(x=>x.date==="2026-12-20"),false);
  assert.equal(plan.additions.find(x=>x.dayOffset===0)?.date,"2026-12-21");
  assert.equal(plan.additions.find(x=>x.dayOffset===13)?.date,"2026-12-27");
});
