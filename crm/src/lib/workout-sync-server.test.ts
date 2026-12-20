import { test } from "node:test";
import assert from "node:assert/strict";
import { planWorkoutTemplateSync } from "./workout-sync-server";
import { assignedWorkoutWeek } from "./workout-sync-coverage";

process.env.TRAINER_WORKOUT_SYNC_ENABLED = "1";
const sourceExercise={id:"source-ex",logicalId:null,movement:"Squat",reps:"5",sortOrder:0};
const source={id:"source-a",logicalId:null,name:"Full body",dayLabel:"Training",scheduledDays:[3,5],sessionFocus:"Practice",sortOrder:0,exercises:[sourceExercise]};
const phase={id:"rev",phaseName:"Baseline",phaseStage:"START",trackKey:"STANDARD",startWeek:1,endWeek:3,templates:[source]};
const draft={...phase,revisionId:phase.id,name:"Baseline",durationWeeks:3,workouts:[{...source,sourceId:source.id,exercises:[{sourceId:sourceExercise.id,movement:"Squat",reps:"8"}]}]};
const row={...phase,...source,id:"copy-a",programAssignmentId:"a",sourceTemplateId:source.id,active:true,exercises:[{...sourceExercise,id:"assign-ex",sourceExerciseId:sourceExercise.id,active:true}]};
const custom={...row,id:"custom",sourceTemplateId:null,name:"Custom carry",scheduledDays:[6]};
const assignment={id:"a",trackKey:"STANDARD",startsOn:new Date("2026-12-22"),endsOn:null,weekOffset:0,templateSnapshot:{version:1,workout:{id:"program",durationWeeks:3}}};
function fixture(rows:object[],sessions:object[]=[],moves:object[]=[]) {
  const findMany=(result:object[])=>({findMany:async()=>result});
  return {
    $queryRaw:async()=>[],
    assignedWorkoutTemplate:findMany(rows),
    workoutSession:findMany(sessions),
    coachingDayMove:findMany(moves),
    programAssignmentOverride:findMany([]),
    programAssignmentEvent:findMany([]),
    workoutTemplate:findMany([{id:source.id,logicalId:null}]),
    workoutTemplateExercise:findMany([{id:sourceExercise.id,logicalId:null,workoutTemplate:{id:source.id,logicalId:null}}]),
  } as unknown as Parameters<typeof planWorkoutTemplateSync>[0];
}
const input={a:assignment,programId:"program",current:phase,fromDate:"2026-12-24",draft} as unknown as Parameters<typeof planWorkoutTemplateSync>[1];
test("exact future edits preserve prior, logged, moved and custom occurrences",async()=>{
  const plan=await planWorkoutTemplateSync(fixture([row,custom],[{weekNumber:2,assignedWorkoutTemplateId:row.id}],[{weekNumber:3,sourceDayNumber:3,scheduledFor:new Date("2027-01-07")}]),input);
  assert.deepEqual(plan.changes,[{type:"edit",label:"Full body",count:2,dates:["2026-12-25","2027-01-08"]}]);
  assert.deepEqual(plan.operations.map(op=>op.type==="create"?{type:op.type,logicalId:op.logicalId,coverage:op.coverage}:op),[
    {type:"create",logicalId:"source-a",coverage:{"1":[5],"3":[5]}},
    {type:"cover",id:"copy-a",coverage:{"1":[3],"2":[3,5],"3":[3]}},
  ]);
  assert.equal(plan.operations[0].type==="create"&&plan.operations[0].exercises?.[0].reps,"8");
  const versions=[{...row,scheduleDayCoverage:{"1":[3],"2":[3,5],"3":[3]}},{...row,id:"new",scheduleDayCoverage:{"1":[5],"3":[5]}},custom];
  assert.deepEqual(assignedWorkoutWeek(versions,"STANDARD",1)?.templates.map(x=>[x.id,x.scheduledDays]),[["copy-a",[3]],["new",[5]],["custom",[6]]]);
  assert.deepEqual(assignedWorkoutWeek(versions,"STANDARD",2)?.templates.map(x=>[x.id,x.scheduledDays]),[["copy-a",[3,5]],["custom",[6]]]);
});
test("do not shift half of a workout onto a new day when its old date cannot move",async()=>{
  const shift={...input,draft:{...input.draft,workouts:[{...input.draft.workouts[0],scheduledDays:[4,5]}]}};
  const plan=await planWorkoutTemplateSync(fixture([row]),shift);
  assert.equal(plan.changes.some(c=>c.dates.includes("2026-12-24")),false);
  assert.equal(plan.changes.some(c=>c.type==="add"&&c.dates.includes("2026-12-31")),true);
});
test("a client-specific prescription protects its workout from source updates",async()=>{
  const customized={...row,exercises:[{...row.exercises[0],reps:"20"}]};
  const plan=await planWorkoutTemplateSync(fixture([customized,custom]),input);
  assert.deepEqual(plan.operations,[]);
  assert.match(plan.skips[0].reason,/customization/);
});

test("safely adds another exercise and merges untouched fields without replacing client work",async()=>{
  const customized={...row,exercises:[{...row.exercises[0],reps:"20"},{...row.exercises[0],id:"client-only",sourceExerciseId:null,movement:"Carry",sortOrder:1}]};
  const updated={...input,draft:{...input.draft,workouts:[{...input.draft.workouts[0],exercises:[{...input.draft.workouts[0].exercises[0],sets:"4"},{movement:"Row",reps:"12"}]}]}};
  const plan=await planWorkoutTemplateSync(fixture([customized,custom]),updated);
  const apply=plan.operations.find(op=>op.type==="create");
  assert.deepEqual(apply?.exercises?.map(ex=>[ex.movement,ex.sets??null,ex.reps,ex.active]),[["Squat","4","20",true],["Carry",null,"5",true],["Row",null,"12",true]]);
});
