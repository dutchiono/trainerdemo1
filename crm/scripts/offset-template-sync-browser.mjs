import assert from "node:assert/strict";

/** Exercise real template review endpoints and the visible assignment form
 * in the disposable browser walkthrough. No production records or pushes. */
export async function verifyOffsetTemplateSync({ page, prisma, origin, organizationId, timezone, report }) {
  const post=async(path,data,status=200)=>{
    const response=await page.request.post(origin+path,{data,headers:{origin}});
    assert.equal(response.status(),status,await response.text());
    return response.json();
  };
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const shift=(date,days)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
  const utcDay=date=>new Date(date+"T12:00:00Z").getUTCDay();
  const start=shift(today,-1), effective=shift(today,1), protectedDate=shift(effective,1);
  const anchor=shift(start,-utcDay(start)-7);
  const lastDate=shift(anchor,4*7-1);
  const sourceDate=offset=>shift(anchor,Math.floor(offset/7)*7+(offset%7+1)%7);
  const expected=Array.from({length:28},(_,i)=>i).filter(i=>sourceDate(i)>=effective && sourceDate(i)<=lastDate && sourceDate(i)!==protectedDate);
  assert(expected.length>2);
  const fixture=await prisma.client.create({data:{organizationId,status:"ACTIVE",firstName:"Offset",lastName:"Reviewfixture",optionalCoachingDataOptInAt:new Date()}});
  const makeRoutine=async(kind,name)=>{
    const template=await post("/api/programs",{kind,name,durationWeeks:4},201);
    const routine=await post("/api/program-routines",{action:"createRoutine",programId:template.id,type:kind,name:name+" Daily",week:1,day:1,everyWeek:true,daily:true});
    const item=await post("/api/program-routines",{action:"addItem",routineId:routine.id,type:kind,title:name+" Existing",target:"10"});
    return {template,routine,item:await prisma.routineItem.findFirstOrThrow({where:{routineId:routine.id,title:name+" Existing"}})};
  };
  const habit=await makeRoutine("HABIT","QA Offset habit");
  const nutrition=await makeRoutine("NUTRITION","QA Offset nutrition");
  const defaults={caloriesTarget:2200,proteinGrams:150,carbsGrams:200,fatGrams:70,waterOunces:100};
  await prisma.program.update({where:{id:nutrition.template.id},data:{nutritionDefaults:defaults}});
  const workout=await post("/api/workouts/programs",{name:"QA Offset workout",durationWeeks:4},201);
  const phase={name:"QA Offset workout",durationWeeks:4,phaseName:"Base",phaseStage:"START",startWeek:1,endWeek:4,trackKey:"STANDARD",
    workouts:[{name:"QA Offset session",dayLabel:"Daily",scheduledDays:[1,2,3,4,5,6,7],sessionFocus:"Strength",exercises:[{movement:"QA Offset lift",sets:"1",reps:"8"}]}]};
  await post("/api/workouts/programs/"+workout.id+"/revision",phase);
  const planIds={clientId:fixture.id,startsOn:start,workoutProgramId:workout.id,nutritionProgramId:nutrition.template.id,habitProgramId:habit.template.id};
  const twelve=await post("/api/programs",{kind:"HABIT",name:"QA Twelve weeks",durationWeeks:12},201);
  for(const offset of [12,259]){
    const rejected=await post("/api/workouts/assign",{clientId:fixture.id,startsOn:start,habitProgramId:twelve.id,weekOffset:offset},400);
    assert.match(rejected.error,/Starting week.*outside.*12 weeks/);
  }
  assert.match((await post("/api/workouts/assign",{...planIds,weekOffset:4},400)).error,/outside.*4 weeks/);
  assert.equal(await prisma.programAssignment.count({where:{clientId:fixture.id}}),0,"Invalid offset must not create any pillar");
  await page.goto(origin+"/clients/"+fixture.id);
  const form=page.locator("form").filter({has:page.getByRole("heading",{name:"Assign program or template",exact:true})});
  await form.getByRole("combobox",{name:"Habit template",exact:true}).selectOption(twelve.id);
  await form.getByText("Advanced settings",{exact:true}).click();
  const field=form.getByLabel("Starting week offset",{exact:true});
  assert.equal(await field.getAttribute("max"),"11");
  await field.fill("12");
  await form.getByRole("button",{name:"Assign program",exact:true}).click();
  await form.getByText(/Starting week offset must be between 0 and 11/).waitFor();
  await form.getByRole("combobox",{name:"Nutrition template",exact:true}).selectOption(nutrition.template.id);
  assert.equal(await field.getAttribute("max"),"3","Shortest selected pillar defines starting week");
  assert.equal(await prisma.programAssignment.count({where:{clientId:fixture.id}}),0);
  const plan=await post("/api/workouts/assign",{...planIds,weekOffset:1},201);
  const sourceHabit=await prisma.routineItem.findUniqueOrThrow({where:{id:habit.item.id}});
  const blocked=await post("/api/program-routines",{action:"addItem",routineId:habit.routine.id,type:"HABIT",title:"Legacy bypass",target:"100"},409);
  assert.match(blocked.error,/linked athlete programs/);
  await post("/api/program-routines",{action:"deleteItem",id:habit.item.id},409);
  assert.deepEqual(await prisma.routineItem.findUniqueOrThrow({where:{id:habit.item.id}}),sourceHabit);
  assert.equal(await prisma.routineItem.count({where:{routineId:habit.routine.id,title:"Legacy bypass"}}),0);
  await post("/api/program-routines",{action:"setNutritionDefaults",programId:nutrition.template.id,...defaults,proteinGrams:999},409);
  assert.deepEqual((await prisma.program.findUniqueOrThrow({where:{id:nutrition.template.id}})).nutritionDefaults,defaults);
  const workoutRevisions=await prisma.workoutPlanRevision.count({where:{programId:workout.id}});
  await post("/api/workouts/programs/"+workout.id+"/revision",{...phase,phaseName:"Legacy bypass"},409);
  assert.equal(await prisma.workoutPlanRevision.count({where:{programId:workout.id}}),workoutRevisions);
  const rows=kind=>prisma.assignedRoutineItem.findMany({where:{assignedRoutine:{programAssignmentId:plan.id,type:kind}},include:{assignedRoutine:true},orderBy:{id:"asc"}});
  const beforeHabit=await rows("HABIT");
  const custom=beforeHabit.find(row=>sourceDate(row.assignedRoutine.dayOffset)===effective);
  assert(custom);
  const customValue=await prisma.assignedRoutineItem.update({where:{id:custom.id},data:{target:"Client-specific"}});
  const log=await prisma.dailyCoachingLog.create({data:{clientId:fixture.id,dayKey:protectedDate,itemKey:"metric:proteinGrams",assignmentId:plan.id,kind:"NUTRITION",title:"Protein",target:"150 g",actual:"150",status:"COMPLETED"}});
  const savedPersonal=await prisma.nutritionPlan.create({data:{clientId:fixture.id,coachOverride:true,carbsGrams:185}});
  const review=async(kind,programId,mutation)=>{
    const draft={kind,programId,mutation};
    const baseline=await post("/api/template-change-review",{...draft,action:"inspect"});
    assert.equal(baseline.linkedPlanCount,1);
    const preview=await post("/api/template-change-review",{...draft,action:"preview",baselineToken:baseline.baselineToken});
    assert.equal(preview.affectedPlanCount,1,JSON.stringify(preview));
    assert(preview.changes.every(change=>change.dates.every(day=>day>=effective&&day<=lastDate)),JSON.stringify(preview));
    const saved=await post("/api/template-change-review",{...draft,action:"commit",baselineToken:baseline.baselineToken,previewToken:preview.previewToken});
    assert.equal(saved.applied,1,JSON.stringify(saved));
    return preview;
  };
  for(const [kind,data] of [["HABIT",habit],["NUTRITION",nutrition]]){
    await review(kind,data.template.id,{action:"addItem",routineId:data.routine.id,type:kind,title:"QA Offset added "+kind,target:"1"});
    const additions=(await rows(kind)).filter(row=>row.title==="QA Offset added "+kind);
    assert.deepEqual(additions.map(row=>row.assignedRoutine.dayOffset).sort((a,b)=>a-b),expected,"Added items must use the assigned source weeks and actual dates");
    await review(kind,data.template.id,{action:"updateItem",id:data.item.id,type:kind,title:data.item.title,target:"20"});
    const originals=(await rows(kind)).filter(row=>row.sourceItemId===data.item.id);
    for(const row of originals){
      const date=sourceDate(row.assignedRoutine.dayOffset);
      const wanted=kind==="HABIT"&&row.id===custom.id?"Client-specific":date>=effective&&date!==protectedDate?"20":"10";
      assert.equal(row.target,wanted,kind+" "+date);
    }
  }
  await review("NUTRITION",nutrition.template.id,{action:"setNutritionDefaults",programId:nutrition.template.id,...defaults,proteinGrams:180,carbsGrams:250});
  const overrides=await prisma.programAssignmentOverride.findMany({where:{programAssignmentId:plan.id,category:"NUTRITION_TEMPLATE"}});
  const protein=overrides.find(row=>row.field==="proteinGrams");
  assert.equal(protein?.effectiveOn.toISOString().slice(0,10),effective);
  assert.equal(protein?.value.through,lastDate);
  assert.deepEqual(protein?.value.excluded,[protectedDate]);
  assert.equal(overrides.find(row=>row.field==="carbsGrams")?.value.target,250,"Customized carb target retains new underlying template baseline");
  assert.deepEqual(await prisma.nutritionPlan.findUniqueOrThrow({where:{clientId:fixture.id}}),savedPersonal);
  assert.deepEqual(await prisma.dailyCoachingLog.findUniqueOrThrow({where:{id:log.id}}),log);
  const sourcePhase=await prisma.workoutPlanRevision.findFirstOrThrow({where:{programId:workout.id,active:true},include:{templates:{include:{exercises:true}}}});
  const [source]=sourcePhase.templates;
  const oldWorkout=await prisma.assignedWorkoutTemplate.findFirstOrThrow({where:{programAssignmentId:plan.id},include:{exercises:true}});
  const savedWorkout=await prisma.assignedWorkoutExercise.update({where:{id:oldWorkout.exercises[0].id},data:{reps:"14"}});
  const draft={...phase,revisionId:sourcePhase.id,workouts:[{...phase.workouts[0],sourceId:source.logicalId||source.id,exercises:[{...phase.workouts[0].exercises[0],sourceId:source.exercises[0].logicalId||source.exercises[0].id,sets:"3",reps:"12"}]}]};
  await review("WORKOUT",workout.id,draft);
  const after=await prisma.assignedWorkoutTemplate.findMany({where:{programAssignmentId:plan.id},include:{exercises:true}});
  const updated=after.find(row=>row.id!==oldWorkout.id);
  assert(updated,"Offset workout receives source change");
  assert.equal(updated.exercises[0].sets,"3");
  assert.equal(updated.exercises[0].reps,"14");
  const covered=Object.entries(updated.scheduleDayCoverage).flatMap(([week,days])=>days.map(day=>shift(anchor,(Number(week)-1)*7+day%7))).sort();
  assert.deepEqual(covered,Array.from({length:28},(_,i)=>shift(anchor,i)).filter(day=>day>=effective&&day<=lastDate),"Workout uses the actual offset start and stops at the correct end");
  assert.deepEqual(await prisma.assignedWorkoutExercise.findUniqueOrThrow({where:{id:savedWorkout.id}}),savedWorkout);
  assert.equal((await prisma.assignedRoutineItem.findUniqueOrThrow({where:{id:customValue.id}})).target,"Client-specific");
  report("offset plans receive all three template changes on correct calendar dates; invalid starting weeks, custom rows, old snapshots and logs are protected");
}
