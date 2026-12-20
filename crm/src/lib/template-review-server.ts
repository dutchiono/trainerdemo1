import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { addDays, mondayOfWeek, zonedDateKey } from "@/lib/client-experience";
import { materializeRoutineSchedule, routineScheduleNotes } from "@/lib/routine-schedule";
import { syncTemplateAdditionsInTransaction, TemplateAdditionError } from "@/lib/template-additions-server";
import { routineMutationSchema, saveWorkoutTemplate, workoutMutationSchema, type RoutineMutation, type WorkoutMutation } from "@/lib/template-mutations";

const id = z.string().min(1).max(128);
const token = z.string().regex(/^\d{13}\.[a-f0-9]{32}\.[a-f0-9]{64}$/);
const secureEqual = (a:string,b:string) => a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const base = z.object({ kind:z.enum(["HABIT","NUTRITION","WORKOUT"]), programId:id, mutation:z.unknown() });
const scope = { assignmentIds:z.array(id).min(1).max(20), fromDate:z.iso.date() };
export const templateReviewSchema = z.discriminatedUnion("action", [
  base.extend({action:z.literal("inspect")}),
  base.extend({action:z.literal("preview"),baselineToken:token,...scope}),
  base.extend({action:z.literal("commit"),baselineToken:token,assignmentIds:scope.assignmentIds.optional(),fromDate:scope.fromDate.optional(),previewToken:token.optional()})
]);

type Input = z.infer<typeof templateReviewSchema>;
type Actor = { id:string; organizationId:string; role:string };
type ChangeType = "add" | "edit" | "remove";
type Change = { type:ChangeType; label:string; count:number; dates?:string[] };
type Skip = { reason:string; count:number };
type AssignmentPlan = { id:string; label:string; changes:Change[]; skips:Skip[]; fingerprint?:string; rows?:{id:string; date:string}[] };
type Routine = { id:string; name:string; dayOffset:number; notes:string|null; items:Item[] };
type Item = { id:string; type:string; title:string; target:string|null; instructions:string|null; sortOrder:number; mediaUrl:string|null };
const fail = (message:string,status:number): never => { throw new TemplateAdditionError(message,status); };
const hash = (x:unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const date = (x:Date) => x.toISOString().slice(0,10);
const label = (x:Pick<Item,"title"|"target">) => [x.title,x.target].filter(Boolean).join(" · ");
const equality = (a:unknown,b:unknown) => hash(a) === hash(b);
const norm = (v:string) => v.trim().toLowerCase().replace(/\s+/g," ");
const asObject = (v:unknown):Record<string,unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
const itemValues = (x:Pick<Item,"title"|"target"|"instructions"|"mediaUrl">) => [x.title,x.target,x.instructions,x.mediaUrl];
const reasonText:Record<string,string> = {
  protectedDate:"Before the effective date or already logged",
  outsideProgram:"Outside this assignment’s dates",
  legacyAssignment:"Older or offset plan cannot be updated safely",
  changedSchedule:"A coach moved or removed this day",
  alreadyAssigned:"Already assigned or previously removed",
  existingTarget:"A matching target already exists on this day",
};

function setupRoutine(kind:"HABIT"|"NUTRITION",program:{id:string;durationWeeks:number|null;routines:Routine[];nutritionDefaults:unknown},m:RoutineMutation) {
  if (("programId" in m && m.programId !== program.id) || ("type" in m && m.type !== kind)) fail("Change does not match this template",400);
  const rows=program.routines;
  const byItem=("id" in m && (m.action==="updateItem" || m.action==="deleteItem")) ? rows.find(r=>r.items.some(i=>i.id===m.id&&i.type===kind)) : undefined;
  const routine = m.action==="addItem" ? rows.find(r=>r.id===m.routineId) : m.action==="deleteRoutine" ? rows.find(r=>r.id===m.id) : byItem;
  const previous = "id" in m ? routine?.items.find(i=>i.id===m.id&&i.type===kind) : undefined;
  if ((m.action==="addItem" || m.action==="deleteRoutine" || m.action==="updateItem" || m.action==="deleteItem") && !routine) fail("This template item changed. Reload and try again.",409);
  if (m.action==="createRoutine" && m.week>(program.durationWeeks||1)) fail("Week is outside this program",400);
  if (m.action==="setNutritionDefaults" && kind!=="NUTRITION") fail("This is not a Nutrition template",400);
  if ("expected" in m && m.expected) {
    const x=m.expected;
    if((m.action==="updateItem"||m.action==="deleteItem")&&"title" in x&&previous&&
      !equality([previous.title,previous.target||"",previous.instructions||""],[x.title,x.target||"",x.instructions||""])) fail("This item changed since you opened the editor. Reload before saving.",409);
    if(m.action==="deleteRoutine"&&"itemIds" in x&&routine&&
      !equality([routine.name,routine.items.map(i=>i.id).sort()],[x.name,[...x.itemIds].sort()])) fail("This program day changed. Reload before removing it.",409);
  }
  const draft = m.action==="addItem" ? { id:"review-new-item", type:kind, title:m.title,target:m.target||null,instructions:m.instructions||null,mediaUrl:null,sortOrder:(Math.max(0,...routine!.items.map(r=>r.sortOrder)))+1 } :
    m.action==="updateItem" && previous ? {...previous,title:m.title,target:m.target||null,instructions:m.instructions||null} : undefined;
  let changes:{type:ChangeType;label:string}[]=[];
  let templateOnly:string|undefined;
  if(m.action==="addItem" && draft) changes=[{type:"add",label:label(draft)}];
  if(m.action==="updateItem" && previous && draft && !equality(itemValues(previous),itemValues(draft))) changes=[{type:"edit",label:label(previous)+" → "+label(draft)}];
  if(m.action==="deleteItem" && previous) changes=[{type:"remove",label:label(previous)}];
  if(m.action==="deleteRoutine" && routine) changes=[{type:"remove",label:routine.name+" (program day)"},...routine.items.filter(i=>i.type===kind).map(i=>({type:"remove" as const,label:label(i)}))];
  if(m.action==="createRoutine") {
    changes=[{type:"add",label:m.name+" (empty program day)"}];
    templateOnly="An empty program day has no tasks to add. Add a task to schedule it.";
  }
  if(m.action==="setNutritionDefaults") {
    const old=asObject(program.nutritionDefaults);
    const fields=["caloriesTarget","proteinGrams","carbsGrams","fatGrams","waterOunces"] as const;
    if(m.expected && fields.some(k=>(old[k]??null)!==m.expected?.[k])) fail("Nutrition targets changed since you opened the editor. Reload before saving.",409);
    const names=["Calories","Protein (g)","Carbs (g)","Fat (g)","Water (oz)"];
    changes=fields.flatMap((field,i)=>(old[field]??null)!==m[field] ? [{type:"edit" as const,label:names[i]+": "+String(old[field]??"not set")+" → "+String(m[field]??"not set")}] : []);
    templateOnly="Program-wide nutrition targets are fixed on existing assignments. Change athlete-specific targets in the client’s plan.";
  }
  const proposed = rows.map(row=>m.action==="addItem" && draft && row.id===routine?.id ? {...row,items:[...row.items,draft]} :
    m.action==="updateItem" && draft && row.id===routine?.id ? {...row,items:row.items.map(i=>i.id===draft.id?draft:i)} :
    m.action==="deleteItem" && previous && row.id===routine?.id ? {...row,items:row.items.filter(i=>i.id!==previous.id)} : row).filter(row=>m.action!=="deleteRoutine"||row.id!==routine?.id);
  return { changes,routine,previous,draft,templateOnly,proposed };
}

async function saveRoutine(tx:Prisma.TransactionClient,actor:Actor,programId:string,mutation:RoutineMutation,setup:ReturnType<typeof setupRoutine>,newItemId:string) {
  const m=mutation;
  switch(m.action) {
    case "createRoutine": return tx.routine.create({data:{organizationId:actor.organizationId,programId,name:m.name,dayOffset:(m.week-1)*7+(m.daily?0:m.day-1),notes:routineScheduleNotes(m.everyWeek,m.daily)}});
    case "addItem": return tx.routineItem.create({data:{...setup.draft!,id:newItemId,type:m.type,routineId:setup.routine!.id}});
    case "updateItem": return tx.routineItem.update({where:{id:m.id},data:{title:m.title,target:m.target||null,instructions:m.instructions||null}});
    case "deleteItem": return tx.routineItem.delete({where:{id:m.id}});
    case "deleteRoutine": return tx.routine.delete({where:{id:m.id}});
    case "setNutritionDefaults": {
      const {caloriesTarget,proteinGrams,carbsGrams,fatGrams,waterOunces}=m;
      return tx.program.update({where:{id:programId},data:{nutritionDefaults:{caloriesTarget,proteinGrams,carbsGrams,fatGrams,waterOunces}}});
    }
  }
}

const frozenFor = (kind:Input["kind"],value:unknown) => {
  const s=parseAssignmentSnapshot(value);
  return kind==="HABIT"?s?.habits:kind==="NUTRITION"?s?.nutrition:s?.workout;
};

export async function reviewTemplate(input:Input,actor:Actor,originSecret:string) {
  if (!["OWNER","ADMIN","TRAINER"].includes(actor.role)) fail("Only a coach can edit templates",403);
  return prisma.$transaction(async tx=>{
    const program=await tx.program.findFirst({where:{id:input.programId,organizationId:actor.organizationId,kind:input.kind},include:{
      organization:{select:{timezone:true}},
      routines:{orderBy:[{dayOffset:"asc"},{createdAt:"asc"},{id:"asc"}],include:{items:{orderBy:[{sortOrder:"asc"},{id:"asc"}]}}},
      workoutRevisions:{where:{active:true},orderBy:{id:"asc"},include:{templates:{orderBy:[{sortOrder:"asc"},{id:"asc"}],include:{exercises:{orderBy:[{sortOrder:"asc"},{id:"asc"}]}}}}}
    }});
    if(!program) return fail("Template not found",404);
    const workoutParsed=input.kind==="WORKOUT"?workoutMutationSchema.safeParse(input.mutation):null;
    const routineParsed=input.kind!=="WORKOUT"?routineMutationSchema.safeParse(input.mutation):null;
    if(workoutParsed&&!workoutParsed.success) return fail(workoutParsed.error.issues[0]?.message||"Check the workout template",400);
    if(routineParsed&&!routineParsed.success) return fail("Check the program day or item details",400);
    const workout=workoutParsed?.data;
    const routine=routineParsed?.data;
    const setup=routine && input.kind!=="WORKOUT"?setupRoutine(input.kind,program,routine):undefined;
    const sourceWorkout=workout?.revisionId?program.workoutRevisions.find(r=>r.id===workout.revisionId):undefined;
    if(workout?.revisionId&&!sourceWorkout) fail("This workout phase changed. Reload before saving.",409);
    const changes=setup?.changes??workoutChanges(program,sourceWorkout,workout!);
    const earliestDate=addDays(zonedDateKey(new Date(),program.organization.timezone),1);
    const linked= input.kind==="HABIT"?{habitProgramId:program.id}:input.kind==="NUTRITION"?{nutritionProgramId:program.id}:{programId:program.id,workoutEnabled:true};
    const matches=await tx.programAssignment.findMany({where:{...linked,status:"ACTIVE",client:{organizationId:actor.organizationId},program:{organizationId:actor.organizationId}},
      orderBy:{id:"asc"},select:{id:true,clientId:true,programId:true,templateSnapshot:true,startsOn:true,endsOn:true,weekOffset:true,
        client:{select:{firstName:true,lastName:true,assignedTrainerId:true}},program:{select:{name:true}}}
    });
    const visible=matches.filter(a=>actor.role!=="TRAINER" || a.client.assignedTrainerId===actor.id);
    const display=(a:(typeof matches)[number])=>({id:a.id,label:a.client.firstName+" "+a.client.lastName+" · "+a.program.name+" · started "+date(a.startsOn)});
    const sign=(scope:string,value:unknown)=>createHmac("sha256",originSecret).update(scope).update(JSON.stringify(value)).digest("hex");
    const now=Date.now();
    const [issued,nonce]=input.action==="inspect"?[String(now),randomUUID().replaceAll("-","")]:input.baselineToken.split(".");
    const wrap=(signature:string)=>[issued,nonce,signature].join(".");
    const baselineToken=wrap(sign("trainer-template-save-baseline-v1",[issued,nonce,actor.id,actor.organizationId,input.kind,program,workout??routine]));
    const hasLegacy=matches.some(a=>frozenFor(input.kind,a.templateSnapshot)?.id!==program.id);
    const workoutReason="Existing workouts keep their assigned phase and exercise history. Save this revision for new assignments or edit the client’s workout directly.";
    if(input.action==="inspect") return { changes,assignments:visible.map(display),earliestDate,baselineToken,
      applyUnavailableReason: workout?workoutReason:setup?.templateOnly,
      saveUnavailableReason: hasLegacy?"An older active assignment still reads this template directly. Save is blocked so it cannot change that plan without review.":undefined };
    if(!secureEqual(input.baselineToken,baselineToken)||Number(issued)>now||now-Number(issued)>15*60_000) fail("The preview expired or the template changed. Open review again.",409);
    if(hasLegacy) fail("An older active assignment still reads this template directly. Save is blocked so it cannot change that plan without review.",409);
    const selection=input.assignmentIds;
    if((input.assignmentIds||input.fromDate||(input.action==="commit"&&input.previewToken))&&(!selection||!input.fromDate)) fail("Choose clients and an effective date",400);
    if(selection && new Set(selection).size!==selection.length) fail("Choose each plan once",400);
    if(input.fromDate&&input.fromDate<earliestDate) fail("Choose tomorrow or a later date",400);
    const chosen=selection?visible.filter(a=>selection.includes(a.id)):[];
    if(selection&&chosen.length!==selection.length) fail("A selected plan is no longer available for this template",409);
    const newItemId="rti_"+hash([baselineToken,"new"]).slice(0,28);
    const candidate=setup&&input.kind!=="WORKOUT"?{id:program.id,kind:input.kind,durationWeeks:program.durationWeeks,routines:setup.proposed.map(r=>({...r,items:r.items.map(i=>i.id==="review-new-item"?{...i,id:newItemId}:i)}))}:undefined;
    const plans:AssignmentPlan[]=[];
    for(const a of chosen) {
      const out:AssignmentPlan={...display(a),changes:[],skips:[]};
      const fromDate=input.fromDate!;
      if(!changes.length) { plans.push(out); continue; }
      if(workout || setup?.templateOnly) {
        out.skips=[{reason:setup?.templateOnly??workoutReason,count:1}];
      } else if(routine?.action==="addItem" && candidate) {
        const result=await syncTemplateAdditionsInTransaction(tx,{assignmentId:a.id,actorId:actor.id,organizationId:actor.organizationId,fromDate,originSecret},{candidate,newItemId});
        if("additions" in result && result.additions) {
          out.fingerprint="planFingerprint" in result?result.planFingerprint:undefined;
          out.changes=result.additions.map(x=>({type:"add",label:[x.title,x.target].filter(Boolean).join(" · "),count:x.dates.length,dates:x.dates}));
          out.skips=result.skips.map(x=>({reason:reasonText[x.reason]??x.reason,count:x.count}));
        }
      } else if(setup && routine && input.kind!=="WORKOUT") {
        const affected=await planExistingRoutineUpdates(tx,{a,program,kind:input.kind,setup,fromDate,mutation:routine});
        out.changes=affected.changes;
        out.skips=affected.skips;
        out.rows=affected.rows;
      }
      plans.push(out);
    }
    const previewToken=wrap(sign("trainer-template-save-preview-v1",[baselineToken,fromScope(chosen.map(a=>a.id),input.fromDate),plans]));
    if(input.action==="preview") return {previewToken,fromDate:input.fromDate,assignments:plans.map(({id,label,changes,skips})=>({id,label,changes,skips}))};
    if(selection && ((!input.previewToken||!secureEqual(input.previewToken,previewToken)) || !plans.some(p=>p.changes.length))) fail("Nothing can be applied from this preview, or the plans changed. Review again or save only the template.",409);
    if(!changes.length) return {saved:true,applied:0,appliedEntries:0};
    let revisionId:string|undefined;
    if(workout) ({revisionId}=await saveWorkoutTemplate(tx,actor.organizationId,actor.id,program,workout));
    if(routine&&setup) await saveRoutine(tx,actor,program.id,routine,setup,newItemId);
    let applied=0;
    let appliedEntries=0;
    for(const plan of plans) {
      if(!plan.changes.length) continue;
      if(routine?.action==="addItem"&&candidate) {
        const result=await syncTemplateAdditionsInTransaction(tx,{assignmentId:plan.id,actorId:actor.id,organizationId:actor.organizationId,fromDate:input.fromDate,originSecret},{candidate,newItemId,applyReviewed:true});
        if(!("applied" in result) || result.applied!==plan.changes.reduce((n,c)=>n+c.count,0)) fail("A linked plan changed while applying. Nothing was saved.",409);
        applied++;
        appliedEntries+=result.applied as number;
      } else if(plan.rows?.length) {
        const data=routine?.action==="updateItem"&&setup?.draft ? {title:setup.draft.title,target:setup.draft.target,instructions:setup.draft.instructions} : {active:false};
        const result=await tx.assignedRoutineItem.updateMany({where:{id:{in:plan.rows.map(r=>r.id)},active:true,assignedRoutine:{programAssignmentId:plan.id,active:true}},data});
        if(result.count!==plan.rows.length) fail("A linked plan changed while applying. Nothing was saved.",409);
        await tx.programAssignmentEvent.create({data:{programAssignmentId:plan.id,actorId:actor.id,type:"TEMPLATE_REVIEW_APPLIED",metadata:{templateId:program.id,fromDate:input.fromDate??null,changes:plan.changes.map(c=>({type:c.type,label:c.label,count:c.count,dates:c.dates??[]}))}}});
        applied++;
        appliedEntries+=result.count;
      }
    }
    return {saved:true,applied,appliedEntries,revisionId};
  },{isolationLevel:"Serializable",timeout:20000});
}

const fromScope=(ids:string[],fromDate:string|undefined)=>[ids,fromDate??null];


type RevisionDetails = { phaseName:string;phaseOverview:string|null;phaseGoal:string|null;phaseStage:string;startWeek:number;endWeek:number;trackKey:string;
  templates:{name:string;dayLabel:string;scheduledDays:number[];sessionFocus:string;bodyFocus:string|null;purpose:string|null;
    exercises:{movement:string;sets:string|null;reps:string|null;target:string|null;intensity:string|null;intensityDescription:string|null;rest:string|null;cues:string|null;intent:string|null;videoUrl:string|null;weekOverrides:unknown}[]}[] };
function workoutChanges(program:{name:string;description:string|null;durationWeeks:number|null},current:RevisionDetails|undefined,draft:WorkoutMutation) {
  const changes:{type:ChangeType;label:string}[]=[];
  for(const k of ["name","description","durationWeeks"] as const) if ((program[k]??"")!==(draft[k]??"")) changes.push({type:"edit",label:({name:"Program name",description:"Program description",durationWeeks:"Program duration"})[k]});
  if(!current) return [...changes,{type:"add" as const,label:draft.phaseName+" (phase)"},...draft.workouts.map(x=>({type:"add" as const,label:x.name}))];
  for(const k of ["phaseName","phaseOverview","phaseGoal","phaseStage","startWeek","endWeek","trackKey"] as const) if((current[k]??"")!==(draft[k]??"")) changes.push({type:"edit",label:({phaseName:"Phase name",phaseOverview:"Phase overview",phaseGoal:"Phase goal",phaseStage:"Phase stage",startWeek:"First week",endWeek:"Last week",trackKey:"Athlete track"})[k]});
  function comparable(x:RevisionDetails["templates"][number]|WorkoutMutation["workouts"][number]) {
    return [x.name,x.dayLabel,[...new Set(x.scheduledDays)].sort((a,b)=>a-b),x.sessionFocus,x.bodyFocus||"",x.purpose||"",x.exercises.map(e=>[e.movement,e.sets||"",e.reps||"",e.target||"",e.intensity||"",e.intensityDescription||"",e.rest||"",e.cues||"",e.intent||"",e.videoUrl||"",asObject(e.weekOverrides)])];
  }
  const old=current.templates.map(x=>({name:x.name,digest:hash(comparable(x))}));
  const next=draft.workouts.map(x=>({name:x.name,digest:hash(comparable(x))}));
  const unmatched=old.slice();
  const added=next.filter(x=>{const i=unmatched.findIndex(y=>x.digest===y.digest);if(i<0)return true;unmatched.splice(i,1);return false;});
  // Names are used only to describe the visual diff, never to modify an assignment.
  for(const x of added) {
    const i=unmatched.findIndex(y=>x.name===y.name);
    if(i<0) changes.push({type:"add",label:x.name});
    else {unmatched.splice(i,1);changes.push({type:"edit",label:x.name});}
  }
  changes.push(...unmatched.map(x=>({type:"remove" as const,label:x.name})));
  if(!added.length&&!unmatched.length&&!equality(old,next)) changes.push({type:"edit",label:"Workout order"});
  return changes;
}

type ExistingUpdateInput = {
  a:{id:string;clientId:string;programId:string;startsOn:Date;endsOn:Date|null;weekOffset:number;templateSnapshot:unknown};
  program:{id:string;durationWeeks:number|null;routines:Routine[]};
  kind:"HABIT"|"NUTRITION";
  setup: ReturnType<typeof setupRoutine>;
  fromDate:string;
  mutation:RoutineMutation;
};

async function planExistingRoutineUpdates(tx:Prisma.TransactionClient,input:ExistingUpdateInput) {
  const {a,program,kind,setup,fromDate,mutation}=input;
  const plan:{changes:Change[];skips:Skip[];rows:{id:string;date:string}[]}={changes:[],skips:[],rows:[]};
  const skipped=new Map<string,number>();
  const skip=(reason:string)=>skipped.set(reason,(skipped.get(reason)||0)+1);
  const snapshot=parseAssignmentSnapshot(a.templateSnapshot);
  const primary=[snapshot?.workout,snapshot?.nutrition,snapshot?.habits].find(p=>p?.id===a.programId);
  const frozen=frozenFor(kind,a.templateSnapshot);
  const weeks=Math.min(primary?.durationWeeks||0,frozen?.durationWeeks||0,program.durationWeeks||0,260);
  if(!weeks||a.weekOffset!==0) return {...plan,skips:[{reason:"Older or offset plan cannot be updated safely",count:1}]};
  const startsOn=date(a.startsOn);
  const monday=mondayOfWeek(startsOn);
  const horizon=addDays(monday,Math.min(260,primary!.durationWeeks!)*7-1);
  const endsOn=a.endsOn&&date(a.endsOn)<horizon?date(a.endsOn):horizon;
  if(fromDate>endsOn) return {...plan,skips:[{reason:"Outside this assignment’s dates",count:1}]};
  const [routines,logs,moves,overrides,events]=await Promise.all([
    tx.assignedRoutine.findMany({where:{programAssignmentId:a.id,type:kind},include:{items:{orderBy:{id:"asc"}}},orderBy:{id:"asc"}}),
    tx.dailyCoachingLog.findMany({where:{clientId:a.clientId,dayKey:{gte:fromDate,lte:endsOn}},select:{dayKey:true},distinct:["dayKey"]}),
    tx.coachingDayMove.findMany({where:{programAssignmentId:a.id,mode:"WHOLE_DAY"},select:{weekNumber:true,sourceDayNumber:true,scheduledFor:true}}),
    tx.programAssignmentOverride.findMany({where:{programAssignmentId:a.id,category:kind},select:{targetId:true}}),
    tx.programAssignmentEvent.findMany({where:{programAssignmentId:a.id,type:{in:["STRUCTURE_UPDATE","STRUCTURE_REMOVE"]}},select:{metadata:true}})
  ]);
  const sources=mutation.action==="deleteRoutine"?setup.routine?.items.filter(i=>i.type===kind)??[]:setup.previous?[setup.previous]:[];
  const sourceIds=new Set(sources.map(s=>s.id));
  const lookup=new Map(sources.map(s=>[s.id,s]));
  const touched=new Set(overrides.map(o=>o.targetId));
  for(const e of events) { const m=asObject(e.metadata);if(typeof m.entityId==="string") touched.add(m.entityId); }
  const logged=new Set(logs.map(l=>l.dayKey));
  const moved=new Set(moves.map(m=>(m.weekNumber-1)*7+m.sourceDayNumber-1));
  const movedDates=new Set(moves.map(m=>date(m.scheduledFor)));
  const scoped=(rules:Routine[])=>materializeRoutineSchedule(rules.map(r=>({...r,items:r.items.filter(i=>i.type===kind)})),weeks);
  const projected=(rules:Routine[])=>new Set(scoped(rules).flatMap(r=>r.items.map(i=>JSON.stringify([r.routine.id,r.dayOffset,i.id]))));
  const before=projected(program.routines);
  const after=projected(setup.proposed);
  const summaries=new Map<string,Change>();
  const assignedInstances=new Map<string,number>();
  for(const routine of routines) for(const item of routine.items) {
    if(!item.sourceItemId||!sourceIds.has(item.sourceItemId)) continue;
    const k=JSON.stringify([routine.sourceRoutineId,routine.dayOffset,item.sourceItemId]);
    assignedInstances.set(k,(assignedInstances.get(k)||0)+1);
  }
  for(const routine of routines) for(const item of routine.items) {
    if(!item.sourceItemId) continue;
    const original=lookup.get(item.sourceItemId);
    if(!original) continue;
    const day=addDays(monday,routine.dayOffset);
    if(day<fromDate||day<startsOn||day>endsOn||logged.has(day)) {skip("Before the effective date or already logged");continue;}
    if(!routine.active||!item.active||touched.has(item.id)||touched.has(routine.id)||touched.has(item.sourceItemId)||!equality(itemValues(item),itemValues(original))||item.sortOrder!==original.sortOrder) {skip("Client edits or removals preserved");continue;}
    const k=JSON.stringify([routine.sourceRoutineId,routine.dayOffset,item.sourceItemId]);
    if(!before.has(k)||assignedInstances.get(k)!==1||moved.has(routine.dayOffset)||movedDates.has(day)) {skip("Moved or ambiguous client schedule preserved");continue;}
    if(mutation.action==="updateItem"&&(!after.has(k)||routines.some(other=>other.active&&other.dayOffset===routine.dayOffset&&other.items.some(sibling=>sibling.active&&sibling.id!==item.id&&norm(sibling.title)===norm(setup.draft!.title))))) {skip("An existing habit or nutrition target conflicts with this edit");continue;}
    const type=mutation.action==="updateItem"?"edit":"remove";
    const desc=type==="edit"?label(original)+" → "+label(setup.draft!):label(original);
    const c=summaries.get(original.id)??{type,label:desc,count:0,dates:[]};
    c.count++;c.dates!.push(day);
    summaries.set(original.id,c);
    plan.rows.push({id:item.id,date:day});
  }
  plan.changes=[...summaries.values()].map(x=>({...x,dates:x.dates!.sort()}));
  plan.skips=[...skipped.entries()].map(([reason,count])=>({reason,count}));
  if(!plan.changes.length&&!plan.skips.length) plan.skips.push({reason:"This assignment has no matching scheduled instances",count:1});
  return plan;
}
