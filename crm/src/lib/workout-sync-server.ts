import type { Prisma } from "@/generated/prisma/client";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { addDays, mondayOfWeek } from "@/lib/client-experience";
import { TemplateAdditionError } from "@/lib/template-additions-server";
import { resolveWorkoutLineage } from "@/lib/workout-sync-lineage";
import { materializeWorkoutCoverage } from "@/lib/workout-sync-coverage";
import { workoutRevisionKey, type WorkoutMutation } from "@/lib/template-mutations";

type Revision = Prisma.WorkoutPlanRevisionGetPayload<{include:{templates:{include:{exercises:true}}}}>;
type Assigned = Prisma.AssignedWorkoutTemplateGetPayload<{include:{exercises:true}}>;
type Assignment = {id:string; trackKey:string; startsOn:Date; endsOn:Date|null; weekOffset:number; templateSnapshot:unknown};
type Coverage = Record<string,number[]>;
type Change = {type:"add"|"edit"|"remove";label:string;count:number;dates:string[]};
type Skip = {reason:string;count:number};
export type WorkoutSyncOperation =
  | { type:"cover";id:string;coverage:Coverage }
  | { type:"create";logicalId:string;coverage:Coverage };
const unsupported = "This workout phase must belong to an existing athlete track before it can update assigned plans.";
export function workoutSyncUnavailable(current:Revision|undefined,draft:WorkoutMutation) {
  if(process.env.TRAINER_WORKOUT_SYNC_ENABLED!=="1") return "Workout sync is not enabled for this deployment yet.";
  return current && current.trackKey!==draft.trackKey ? unsupported : undefined;
}
const key = (d:Date) => d.toISOString().slice(0,10);
const sorted = (values:number[]) => [...new Set(values)].sort((a,b)=>a-b);
const canonical = (x:unknown):unknown => Array.isArray(x) ? x.map(canonical) : x && typeof x==="object" ? Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])) : x;
const eq = (a:unknown,b:unknown) => JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
type ExerciseValues = {movement:string;sets?:string|null;reps?:string|null;target?:string|null;intensity?:string|null;intensityDescription?:string|null;rest?:string|null;cues?:string|null;intent?:string|null;videoUrl?:string|null;weekOverrides?:unknown};
type SessionValues = {name:string;dayLabel:string;scheduledDays:number[];sessionFocus:string;bodyFocus?:string|null;purpose?:string|null;exercises:ExerciseValues[]};
const exerciseValues = (x:ExerciseValues) => [x.movement,x.sets||"",x.reps||"",x.target||"",x.intensity||"",x.intensityDescription||"",x.rest||"",x.cues||"",x.intent||"",x.videoUrl||"",x.weekOverrides??{}];
const values = (x:SessionValues) => [x.name,x.dayLabel,sorted(x.scheduledDays),x.sessionFocus,x.bodyFocus||"",x.purpose||"",x.exercises.map(exerciseValues)];
const phaseFields = (x:Pick<Revision,"phaseName"|"phaseStage"|"startWeek"|"endWeek"|"trackKey"> & {phaseOverview?:string|null;phaseGoal?:string|null}) => [x.phaseName,x.phaseStage,x.startWeek,x.endWeek,x.trackKey,x.phaseOverview||"",x.phaseGoal||""];
const displayPhaseFields = (x:Parameters<typeof phaseFields>[0]) => [x.phaseName,x.phaseStage,x.trackKey,x.phaseOverview||"",x.phaseGoal||""];
const contentValues=(x:SessionValues)=>values(x).filter((_,i)=>i!==2);
const ordinal = (a:{sortOrder:number;id:string},b:{sortOrder:number;id:string}) => a.sortOrder-b.sortOrder || a.id.localeCompare(b.id);

export async function planWorkoutTemplateSync(tx:Prisma.TransactionClient,{a,programId,current,draft,fromDate}:{a:Assignment;programId:string;current:Revision|undefined;draft:WorkoutMutation;fromDate:string}) {
  const changes:Change[]=[], skips:Skip[]=[], operations:WorkoutSyncOperation[]=[];
  const stop=(reason:string)=>({changes,skips:[{reason,count:1}],operations});
  const unavailable=workoutSyncUnavailable(current,draft);
  if(unavailable) return stop(unavailable);
  const snapshot=parseAssignmentSnapshot(a.templateSnapshot);
  const limit=snapshot?.workout?.id===programId ? Math.min(260,snapshot.workout.durationWeeks||0,draft.durationWeeks) : 0;
  if(!limit || a.weekOffset!==0) return stop("Older or offset workout plan cannot be updated safely");
  if(a.trackKey!==draft.trackKey && draft.trackKey!=="STANDARD") return stop("This plan uses a different workout track");
  const first=key(a.startsOn), monday=mondayOfWeek(first);
  const last=a.endsOn?key(a.endsOn):addDays(monday,limit*7-1);
  const date=(week:number,day:number)=>addDays(monday,(week-1)*7+day-1);
  if(last<fromDate) return stop("Outside this assignment’s dates");
  const lineage=resolveWorkoutLineage(current?.templates??[],draft.workouts,workoutRevisionKey(programId,draft));
  if(!lineage) throw new TemplateAdditionError("These workout items no longer match this phase. Reload before saving.",409);
  await tx.$queryRaw`SELECT "id" FROM "ProgramAssignment" WHERE "id" = ${a.id} FOR UPDATE`;
  const [rows, sessions, moves, overrides, events] = await Promise.all([
    tx.assignedWorkoutTemplate.findMany({where:{programAssignmentId:a.id},include:{exercises:{orderBy:[{sortOrder:"asc"},{id:"asc"}]}},orderBy:{id:"asc"}}),
    tx.workoutSession.findMany({where:{programAssignmentId:a.id},select:{weekNumber:true,assignedWorkoutTemplateId:true,workoutTemplateId:true}}),
    tx.coachingDayMove.findMany({where:{programAssignmentId:a.id},select:{weekNumber:true,sourceDayNumber:true,scheduledFor:true}}),
    tx.programAssignmentOverride.findMany({where:{programAssignmentId:a.id,category:"WORKOUT"},select:{targetId:true}}),
    tx.programAssignmentEvent.findMany({where:{programAssignmentId:a.id,type:{in:["STRUCTURE_UPDATE","STRUCTURE_REMOVE","STRUCTURE_MOVE","STRUCTURE_ADD"]}},select:{metadata:true}}),
  ]);
  if(!rows.length) return stop("No assigned workout snapshot can be safely updated");
  if(!current&&rows.some(r=>r.startWeek<=draft.endWeek&&r.endWeek>=draft.startWeek&&(r.trackKey===a.trackKey||r.trackKey==="STANDARD"))) return stop("This new phase overlaps another assigned phase; adjust its weeks before syncing");
  const sourceIds=[...new Set(rows.flatMap(row=>row.sourceTemplateId?[row.sourceTemplateId]:[]))];
  const records=await tx.workoutTemplate.findMany({where:{id:{in:sourceIds},revision:{programId}},select:{id:true,logicalId:true}});
  if(records.length!==sourceIds.length) return stop("This plan contains workout sources without verifiable lineage");
  const logical = new Map(records.map(x=>[x.id,x.logicalId||x.id]));
  const touched=new Set(overrides.flatMap(o=>o.targetId?[o.targetId]:[]));
  if(overrides.some(o=>!o.targetId)) return stop("This plan has a workout-wide override");
  for(const e of events) {
    const v=e.metadata;
    if(v && typeof v==="object" && !Array.isArray(v)) {
      for(const prop of ["entityId","parentId","targetId"]) if(typeof v[prop]==="string") touched.add(v[prop]);
    }
  }
  const coverage = new Map(rows.map(row=>[row.id,materializeWorkoutCoverage(row)]));
  const changedCoverage = new Set<string>();
  const skip=(reason:string)=>{
    const row=skips.find(x=>x.reason===reason);
    if(row) row.count++; else skips.push({reason,count:1});
  };
  const list=(type:Change["type"],label:string,when:string)=>{
    const row=changes.find(x=>x.type===type&&x.label===label);
    if(row) {row.count++;row.dates.push(when);} else changes.push({type,label,count:1,dates:[when]});
  };
  const hasOverlap=(rows:Assigned[],week:number,day:number)=>rows.filter(r=>r.active && coverage.get(r.id)?.[String(week)]?.includes(day));
  const hasCustom=(row:Assigned,base:Revision["templates"][number])=>{
    if(!current) return true;
    if(!row.active || touched.has(row.id) || row.exercises.some(x=>!x.active||!x.sourceExerciseId||touched.has(x.id))) return true;
    const actual={...row,exercises:[...row.exercises].sort(ordinal)};
    const expected={...base,exercises:[...base.exercises].sort(ordinal)};
    return !eq(values(actual),values(expected)) || row.sortOrder!==base.sortOrder ||
      !eq([row.phaseName,row.phaseStage,row.trackKey,row.phaseOverview||"",row.phaseGoal||""],[current.phaseName,current.phaseStage,current.trackKey,current.phaseOverview||"",current.phaseGoal||""]);
  };
  const before=new Map(current?.templates.map(t=>[t.logicalId||t.id,t])??[]);
  const after=new Map(draft.workouts.map((t,i)=>[lineage[i].id,{...t,sortOrder:i}]));
  for(const id of [...new Set([...before.keys(),...after.keys()])].sort()){
    const old=before.get(id), next=after.get(id);
    const label=next?.name??old!.name;
    const oldValue=old&&{...old,exercises:[...old.exercises].sort(ordinal)};
    const edits=Boolean(current&&oldValue&&next&&(!eq(contentValues(oldValue),contentValues(next))||oldValue.sortOrder!==next.sortOrder||!eq(displayPhaseFields(current),displayPhaseFields(draft))));
    if(current&&oldValue&&next&&!edits&&eq(sorted(oldValue.scheduledDays),sorted(next.scheduledDays))&&eq(phaseFields(current),phaseFields(draft))) continue;
    const linked=rows.filter(r=>r.sourceTemplateId&&logical.get(r.sourceTemplateId)===id);
    // Removed or changed an earlier version, a locally customized row, or a
    // missing copied session: do not guess or restore these from the template.
    if(old&&(!linked.length)) {skip("This workout was changed, removed, or is out of date on this plan");continue;}
    if(!old&&linked.length){skip("This workout is already assigned or was previously removed");continue;}
    const created:Coverage={};
    for(let week=1;week<=limit;week++) {
      const prior=current&&old&&week>=current.startWeek&&week<=current.endWeek?sorted(old.scheduledDays):[];
      const future=next&&week>=draft.startWeek&&week<=draft.endWeek?sorted(next.scheduledDays):[];
      if(!prior.length&&!future.length) continue;
      const candidateDays=sorted([...prior,...future]).filter(day=>edits||!prior.includes(day)||!future.includes(day));
      const logged=sessions.some(s=>s.weekNumber===week&&linked.some(r=>r.id===s.assignedWorkoutTemplateId||r.sourceTemplateId===s.workoutTemplateId));
      const loggedLegacy=sessions.some(s=>s.weekNumber===week&&!s.assignedWorkoutTemplateId);
      const work = candidateDays.map(day=>{
        const when=date(week,day);
        const previous=prior.includes(day), planned=future.includes(day);
        const oldRows=hasOverlap(linked,week,day);
        const moved=moves.some(m=>(m.weekNumber===week&&m.sourceDayNumber===day)||key(m.scheduledFor)===when);
        let reason:string|undefined;
        if(when<fromDate||when<first||when>last) reason="Outside the effective dates";
        else if(logged||loggedLegacy||moved) reason="A workout in this occurrence was already logged or moved";
        else if(draft.trackKey!==a.trackKey&&rows.some(r=>r.active&&r.trackKey===a.trackKey&&r.startWeek<=week&&week<=r.endWeek)) reason="A different track is assigned in this week";
        else if(oldRows.length!==(previous?1:0)) reason="The assigned schedule no longer matches this occurrence";
        else if(oldRows[0] && old && hasCustom(oldRows[0],old)) reason="This workout occurrence was customized or was not updated from an earlier revision";
        else if(!previous&&old&&linked.some(r=>!r.active||hasCustom(r,old))&&!linked.some(r=>r.active&&!hasCustom(r,old)&&coverage.get(r.id)?.[String(week)]?.length)) reason="This workout was changed or removed on this plan";
        return {day,when,previous,planned,oldRows,reason};
      });
      const shifted=work.some(x=>x.previous&&!x.planned)&&work.some(x=>x.planned&&!x.previous);
      const protectedShift=shifted&&work.some(x=>x.previous!==x.planned&&x.reason);
      for(const { day,when,previous,planned,oldRows,reason } of work) {
        if(reason) {
          if(reason!=="Outside the effective dates") skip(reason);
          continue;
        }
        if(protectedShift&&previous!==planned){skip("Both sides of a workout move must be unprotected");continue;}
        if(oldRows[0]){
          const cov=coverage.get(oldRows[0].id)!;
          cov[String(week)]=cov[String(week)].filter(x=>x!==day);
          changedCoverage.add(oldRows[0].id);
        }
        if(planned) (created[String(week)]??=[]).push(day);
        list(previous?planned?"edit":"remove":"add",label,when);
      }
    }
    if(Object.keys(created).length) operations.push({type:"create",logicalId:id,coverage:created});
  }
  for(const id of [...changedCoverage].sort()) operations.push({type:"cover",id,coverage:coverage.get(id)!});
  return {changes,skips,operations};
}

export async function applyWorkoutTemplateSync(tx:Prisma.TransactionClient,{assignmentId,revisionId,operations}:{assignmentId:string;revisionId:string;operations:WorkoutSyncOperation[]}) {
  const revision=await tx.workoutPlanRevision.findUnique({where:{id:revisionId},include:{templates:{include:{exercises:true}}}});
  if(!revision) throw new TemplateAdditionError("Workout revision changed. Nothing was saved.",409);
  for(const operation of operations) {
    if(operation.type==="cover"){
      const result=await tx.assignedWorkoutTemplate.updateMany({where:{id:operation.id,programAssignmentId:assignmentId,active:true},data:{scheduleDayCoverage:operation.coverage}});
      if(result.count!==1) throw new TemplateAdditionError("A selected workout changed. Nothing was saved.",409);
      continue;
    }
    const matches=revision.templates.filter(x=>x.logicalId===operation.logicalId);
    if(matches.length!==1) throw new TemplateAdditionError("Workout lineage changed. Nothing was saved.",409);
    const t=matches[0];
    await tx.assignedWorkoutTemplate.create({data:{
      programAssignmentId:assignmentId,sourceTemplateId:t.id,phaseName:revision.phaseName,phaseOverview:revision.phaseOverview,phaseGoal:revision.phaseGoal,
      phaseStage:revision.phaseStage,startWeek:revision.startWeek,endWeek:revision.endWeek,trackKey:revision.trackKey,name:t.name,dayLabel:t.dayLabel,
      scheduledDays:t.scheduledDays,scheduleDayCoverage:operation.coverage,sessionFocus:t.sessionFocus,bodyFocus:t.bodyFocus,purpose:t.purpose,sortOrder:t.sortOrder,
      exercises:{create:t.exercises.map(x=>({sourceExerciseId:x.id,movement:x.movement,sets:x.sets,reps:x.reps,target:x.target,intensity:x.intensity,intensityDescription:x.intensityDescription,
        rest:x.rest,cues:x.cues,intent:x.intent,videoUrl:x.videoUrl,weekOverrides:x.weekOverrides??undefined,sortOrder:x.sortOrder}))},
    }});
  }
}
