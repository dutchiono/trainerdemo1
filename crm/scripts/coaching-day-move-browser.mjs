import assert from "node:assert/strict";

export async function verifyCoachingDayMoves({origin,prisma,org,admin,adminContext,athlete,athleteContext,unauthorizedContexts,otherAthleteContext,previewContext,timezone,loginAthlete,loginPreview,trainer,trainerContext,assistantContext,outsideContext}) {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const plus=(day,n)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const iso=day=>new Date(day+"T12:00:00Z").getUTCDay()||7;
  const weekday=new Date(today+"T12:00:00Z").getUTCDay();
  const sunday=plus(today,-weekday);
  const firstDay = weekday===6 ? 7 : iso(today);
  const secondDay = weekday===6 ? 1 : iso(plus(today,1));
  const pastDay = [1,2,3,4,5,6,7].find(day=>day!==firstDay && day!==secondDay && (day%7)<weekday);
  const fixture=await prisma.client.create({data:{organizationId:org.id,userId:athlete.id,firstName:"Calendar move",lastName:"Fixture",status:"ACTIVE",optionalCoachingDataOptInAt:new Date()}});
  const ids=[];
  const view=await athleteContext.newPage(), preview=await previewContext.newPage();
  async function post(context,path,data,status) {
    const response=await context.request.post(origin+path,{data,headers:{origin,"sec-fetch-site":"same-origin"}});
    assert.equal(response.status(),status,await response.text());return response.json();
  }
  async function moves(assignmentId,weekNumber){return (await prisma.coachingDayMove.findMany({where:{programAssignmentId:assignmentId,weekNumber},orderBy:{sourceDayNumber:"asc"}})).map(x=>[x.sourceDayNumber,x.scheduledFor.toISOString().slice(0,10),x.mode]);}
  try {
    await Promise.all([loginAthlete(),loginPreview()]);
    const {id}=await post(adminContext,"/api/workouts/programs",{name:"Move fixture program",description:"Disposable",durationWeeks:8},201);ids.push(id);
    const workout=(name,day)=>({name,dayLabel:name,scheduledDays:[day],sessionFocus:"Full Body",exercises:[{movement:"Move fixture",sets:"1",reps:"8"}]});
    await post(adminContext,"/api/workouts/programs/"+id+"/revision",{name:"Move fixture program",durationWeeks:8,phaseName:"Move phase",phaseStage:"START",startWeek:1,endWeek:8,trackKey:"STANDARD",workouts:[workout("Move source",firstDay),workout("Move destination",secondDay),...(pastDay?[workout("Move past",pastDay)]:[])]},200);
    const assign=await post(adminContext,"/api/workouts/assign",{clientId:fixture.id,workoutProgramId:id,startsOn:sunday,weekOffset:5},201);
    const templates=await prisma.assignedWorkoutTemplate.findMany({where:{programAssignmentId:assign.id}});
    const template=name=>templates.find(x=>x.name===name);
    const move=(context,weekNumber,sourceDayNumber,targetDate,status,mode="WORKOUT_ONLY")=>post(context,"/api/coaching-days/move",{assignmentId:assign.id,weekNumber,sourceDayNumber,targetDate,mode},status);
    await view.goto(origin+"/coaching");
    await view.getByRole("heading",{name:"Move this week"}).waitFor();
    const slot=date=>view.locator(`[data-date-key="${date}"]`);
    assert.equal(await view.locator("[data-date-key]").first().getAttribute("data-date-key"),sunday,"Sunday calendar");
    if(weekday!==6){
      await view.getByRole("button",{name:"Workout only",exact:true}).click();
      await slot(today).click();
      await slot(plus(today,1)).click();
      await view.getByRole("status").filter({hasText:"Days swapped."}).waitFor();
      await slot(today).getByText("Move destination",{exact:true}).waitFor();
      await slot(plus(today,1)).getByText("Move source",{exact:true}).waitFor();
      assert.deepEqual(await moves(assign.id,6),[[firstDay,plus(today,1),"WORKOUT_ONLY"],[secondDay,today,"WORKOUT_ONLY"]].sort((a,b)=>a[0]-b[0]));
      const session=await prisma.workoutSession.create({data:{programAssignmentId:assign.id,assignedWorkoutTemplateId:template("Move source").id,weekNumber:6,status:"IN_PROGRESS",startedAt:new Date()}});
      await view.reload();
      await slot(plus(today,1)).getByText("Move source",{exact:true}).waitFor();
      assert(await slot(plus(today,1)).isDisabled(),"In-progress workout is not a valid source or destination");
      const before=await moves(assign.id,6);
      await move(athleteContext,6,secondDay,plus(today,1),409);
      await move(athleteContext,6,firstDay,today,409);
      assert.deepEqual(await moves(assign.id,6),before,"In-progress source/destination history stays put");
      await prisma.workoutSession.update({where:{id:session.id},data:{status:"COMPLETED",completedAt:new Date()}});
      await move(athleteContext,6,secondDay,plus(today,1),409);
      await prisma.workoutSession.update({where:{id:session.id},data:{status:"SKIPPED",startedAt:null,completedAt:null}});
      await move(athleteContext,6,secondDay,plus(today,1),409);
      assert.deepEqual(await moves(assign.id,6),before,"Completed and skipped destination also protected");
      await prisma.workoutSession.delete({where:{id:session.id}});
      if(pastDay) await move(athleteContext,6,pastDay,today,409);
    } else {
      assert(await view.locator("[data-date-key]:not([disabled])").count()===0,"No movable occurrence on the last day of this week");
    }
    const nextSunday=plus(sunday,7), first=plus(nextSunday,firstDay%7), second=plus(nextSunday,secondDay%7);
    const sorted=[[firstDay,second,"WORKOUT_ONLY"],[secondDay,first,"WORKOUT_ONLY"]].sort((a,b)=>a[0]-b[0]);
    for(const context of unauthorizedContexts) await move(context,7,firstDay,second,403);
    await move(otherAthleteContext,7,firstDay,second,404);
    assert.equal((await moves(assign.id,7)).length,0);
    await move(athleteContext,7,firstDay,plus(second,7),400);
    // Read-only trainer preview still exposes the calendar but not actions.
    await preview.goto(origin+"/clients/"+fixture.id);
    await preview.getByRole("button",{name:"Open client view"}).click();
    await preview.goto(origin+"/coaching");
    await preview.getByRole("heading",{name:"This week’s schedule"}).waitFor();
    assert.equal(await preview.getByRole("button",{name:"Workout only",exact:true}).count(),0);
    assert.equal(await preview.locator("[data-date-key]:not([disabled])").count(),0);
    await move(previewContext,7,firstDay,second,403);
    const log=await prisma.dailyCoachingLog.create({data:{clientId:fixture.id,assignmentId:assign.id,dayKey:first,itemKey:"routine:"+assign.id+":fixture",kind:"HABIT",title:"Move history fixture",target:"1",status:"COMPLETED"}});
    await move(athleteContext,7,firstDay,second,409,"WHOLE_DAY");
    await move(athleteContext,7,firstDay,second,200);
    assert.deepEqual(await moves(assign.id,7),sorted);
    await prisma.dailyCoachingLog.delete({where:{id:log.id}});
    // Queue the next workout midweek: previous program must not move into it.
    const later=[first,second].sort()[1], earlier=[first,second].sort()[0];
    const queued=await post(adminContext,"/api/workouts/assign",{clientId:fixture.id,workoutProgramId:id,startsOn:later},201);
    const source=first===earlier?secondDay:firstDay;
    await move(athleteContext,7,source,later,409);
    assert.deepEqual(await moves(assign.id,7),sorted);
    console.log("PASS Calendar moves: Sunday/offset, actual athlete tap-swap, preview/role and effective-date guards, protected logged workouts and routines");
    const statusPath="/api/program-assignments/"+queued.id+"/status";
    await post(assistantContext,statusPath,{status:"COMPLETED"},403);
    await post(otherAthleteContext,statusPath,{status:"COMPLETED"},403);
    await post(outsideContext,statusPath,{status:"COMPLETED"},404);
    await post(trainerContext,statusPath,{status:"COMPLETED"},404);
    assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}})).status,"ACTIVE");
    const statusPage=await adminContext.newPage();
    try {
      await statusPage.goto(origin+"/clients/"+fixture.id);
      const upcoming=statusPage.locator("#program-history article").filter({hasText:"upcoming"});
      const complete=upcoming.getByRole("button",{name:"Complete",exact:true});
      await statusPage.route(origin+statusPath,route=>route.fulfill({status:409,contentType:"application/json",body:JSON.stringify({error:"Synthetic concurrent update. Refresh and try again."})}));
      await complete.click();
      await upcoming.getByRole("alert").filter({hasText:"Synthetic concurrent update. Refresh and try again."}).waitFor();
      assert(await complete.isEnabled());
      await statusPage.unroute(origin+statusPath);
      const response=statusPage.waitForResponse(r=>r.url()===origin+statusPath&&r.request().method()==="POST");
      await complete.click();
      assert.equal((await response).status(),200);
      assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}})).status,"COMPLETED");
      // Repeating the same status must not rewrite the original end or audit event.
      const beforeEnd=(await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}})).endsOn;
      await post(adminContext,statusPath,{status:"COMPLETED"},200);
      assert.deepEqual((await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}})).endsOn,beforeEnd);
      assert.equal(await prisma.programAssignmentEvent.count({where:{programAssignmentId:queued.id,type:"STATUS_COMPLETED"}}),1);
      const otherPillar=await prisma.program.create({data:{organizationId:org.id,createdById:admin.id,kind:"HABIT",status:"ACTIVE",durationWeeks:1,name:"Move separate pillar",routines:{create:{organizationId:org.id,name:"Read",dayOffset:0,items:{create:{type:"HABIT",title:"Read",target:"1 page"}}}}}});
      ids.push(otherPillar.id);
      const habitAssignment=await post(adminContext,"/api/workouts/assign",{clientId:fixture.id,habitProgramId:otherPillar.id,startsOn:later},201);
      // Same calendar day with a different pillar is not a conflict.
      await prisma.client.update({where:{id:fixture.id},data:{assignedTrainerId:trainer.id}});
      await post(trainerContext,statusPath,{status:"ACTIVE"},200);
      assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}})).status,"ACTIVE");
      await post(trainerContext,statusPath,{status:"COMPLETED"},200);
      const closed=await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}});
      const replacement=(await post(adminContext,"/api/workouts/programs",{name:"Move replacement",description:"Disposable",durationWeeks:8},201)).id;
      ids.push(replacement);
      await post(adminContext,"/api/workouts/programs/"+replacement+"/revision",{name:"Move replacement",durationWeeks:8,phaseName:"Move phase",phaseStage:"START",startWeek:1,endWeek:8,trackKey:"STANDARD",workouts:[workout("Replacement workout",firstDay)]},200);
      const replacementAssignment=await post(adminContext,"/api/workouts/assign",{clientId:fixture.id,workoutProgramId:replacement,startsOn:later},201);
      const statusEvents=await prisma.programAssignmentEvent.count({where:{programAssignmentId:queued.id}});
      await post(trainerContext,statusPath,{status:"ACTIVE"},409);
      const afterConflict=await prisma.programAssignment.findUniqueOrThrow({where:{id:queued.id}});
      assert.equal(afterConflict.status,"COMPLETED");
      assert.deepEqual(afterConflict.endsOn,closed.endsOn);
      assert.equal(await prisma.programAssignmentEvent.count({where:{programAssignmentId:queued.id}}),statusEvents);
      assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:replacementAssignment.id}})).status,"ACTIVE");
      assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:habitAssignment.id}})).status,"ACTIVE");
    } finally { await statusPage.close(); }
    console.log("PASS Assignment status: visible errors, owner/admin and assigned trainer only, idempotent status history and same-pillar reopening conflict");
  } finally {
    await Promise.all([view.close(),preview.close()]);
    const assignmentIds=(await prisma.programAssignment.findMany({where:{clientId:fixture.id},select:{id:true}})).map(x=>x.id);
    await prisma.auditEvent.deleteMany({where:{organizationId:org.id,OR:[{entityId:fixture.id},{entityId:{in:assignmentIds}},{entityId:{in:ids}}]}});
    await prisma.client.delete({where:{id:fixture.id}});
    for (const id of ids) await prisma.program.delete({where:{id}});
  }
}
