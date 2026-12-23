import assert from "node:assert/strict";
function add(date,days){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
const dateKey=(d)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
export async function verifyWorkoutOccurrences({origin,prisma,org,owner,athlete,context,adminBrowser,loginAthlete}) {
 assert.equal(process.env.DATABASE_URL,"postgresql://qa:qa@127.0.0.1:55461/trainer_walk");
 const today=dateKey(new Date()), sunday=add(today,-new Date(today+"T12:00:00Z").getUTCDay()-7);
 const client=await prisma.client.create({data:{organizationId:org.id,userId:athlete.id,status:"ACTIVE",firstName:"Repeat",lastName:"Fixture"}});
 const program=await prisma.program.create({data:{organizationId:org.id,createdById:owner.id,name:"Occurrence fixture",kind:"WORKOUT",status:"ACTIVE",durationWeeks:3}});
 try{
  const assignment=await prisma.programAssignment.create({data:{clientId:client.id,programId:program.id,assignedById:owner.id,startsOn:new Date(sunday+"T12:00:00Z"),status:"ACTIVE",templateSnapshot:{version:1,weekStartsSunday:true,workout:null,nutrition:null,habits:null}}});
  const template=await prisma.assignedWorkoutTemplate.create({data:{programAssignmentId:assignment.id,phaseName:"Repeat fixture",name:"Repeated workout",dayLabel:"Monday and Thursday",scheduledDays:[1,4],sessionFocus:"Full Body",startWeek:1,endWeek:3,exercises:{create:{movement:"Repeat fixture exercise",sets:"1",reps:"8"}}},include:{exercises:true}});
  const legacy=await prisma.workoutSession.create({data:{programAssignmentId:assignment.id,assignedWorkoutTemplateId:template.id,weekNumber:1,status:"COMPLETED",completedAt:new Date(add(sunday,1)+"T18:00:00Z"),notes:"Legacy unattributed record",results:{create:{assignedWorkoutExerciseId:template.exercises[0].id,actualReps:"5",completed:true}}},include:{results:true}});
  // A prior move from Monday to Tuesday preserves the Monday source-day key.
  await prisma.coachingDayMove.create({data:{programAssignmentId:assignment.id,weekNumber:1,sourceDayNumber:1,scheduledFor:new Date(add(sunday,2)+"T12:00:00Z"),mode:"WORKOUT_ONLY",movedById:athlete.id}});
  await loginAthlete();
  const page=await context.newPage();
  await page.addInitScript(id=>localStorage.setItem(`trainer-workspace-guide-v2:${id}:athlete`,"yes"),athlete.id);
  try{
   const base={assignmentId:assignment.id,templateId:template.id,weekNumber:1,status:"COMPLETED",results:[]};
   const old=await context.request.post(origin+"/api/workouts/log",{data:base});assert.equal(old.status(),409,await old.text());
   const invalid=await context.request.post(origin+"/api/workouts/log",{data:{...base,sourceDayNumber:2}});assert.equal(invalid.status(),409,await invalid.text());
   await page.goto(origin+"/workouts/"+template.id+"?week=1");
   await page.getByRole("link",{name:"Monday",exact:true}).waitFor();
   await page.getByRole("link",{name:"Thursday",exact:true}).waitFor();
   await page.goto(origin+"/workouts?week=1");
   const monday=page.locator(`a[href*="/workouts/${template.id}"][href*="day=1"]`), thursday=page.locator(`a[href*="/workouts/${template.id}"][href*="day=4"]`);
   assert.equal(await monday.count(),1);assert.equal(await thursday.count(),1);
   assert(!/Completed/.test(await monday.innerText()));assert(!/Completed/.test(await thursday.innerText()));
   await page.locator(`#workout-history-${legacy.id}`).waitFor();
   await monday.click();
   await page.waitForURL("**/workouts/"+template.id+"?week=1&day=1");
   await page.getByRole("button",{name:"Start Workout",exact:true}).click();
   await page.getByRole("button",{name:"Mark set 1 complete",exact:true}).click();
   await page.getByRole("button",{name:"Minimize rest timer"}).click();
   await page.getByRole("button",{name:"Finish Workout",exact:true}).click();
   const finish=page.getByRole("dialog",{name:"Finish workout"});
   const save=page.waitForResponse(res=>res.url()===origin+"/api/workouts/log"&&res.request().method()==="POST");
   await finish.getByRole("button",{name:"Complete & Save Workout"}).click();
   const one=await save;assert.equal(one.status(),200,await one.text());const first=await one.json();
   const firstRow=await prisma.workoutSession.findUniqueOrThrow({where:{id:first.id},include:{results:true}});assert.equal(firstRow.sourceDayNumber,1);assert.equal(firstRow.status,"COMPLETED");
   assert.notEqual(firstRow.id,legacy.id);
   // A completion must not count toward another repeat day's reminder or a
   // historical unkeyed target. Use only synthetic delivery rows, no sends.
   const acceptedAt = new Date(firstRow.completedAt.getTime()-5000);
   for(const [key,day] of [["source-one",1],["source-four",4],["old-unkeyed",undefined]]) {
    await prisma.reminderDelivery.create({data:{organizationId:org.id,userId:athlete.id,deviceId:"fixture-occurrence",kind:"PROGRAM",dedupeKey:key,status:"ACCEPTED",acceptedAt,createdAt:new Date(acceptedAt.getTime()-1000),
      targets:[{kind:"WORKOUT",clientId:client.id,assignmentId:assignment.id,weekNumber:1,templateId:template.id,assignedTemplate:true,...(day==null?{}:{sourceDayNumber:day})}]}});
   }
   const report=await adminBrowser.newPage();
   async function checkReport(completed) {
    await report.goto(origin+"/insights");
    const panel=report.getByRole("region",{name:"Reminder activity",exact:true});
    const row=panel.getByRole("rowheader",{name:"Workouts",exact:true}).locator("..");
    await row.waitFor();
    assert.deepEqual(await row.getByRole("cell").allTextContents(),["3","0",String(completed)]);
   }
   try{await checkReport(1);}finally{await report.close();}
   await page.getByRole("button",{name:"Review / Edit Workout Log",exact:true}).waitFor();
   await page.goto(origin+"/workouts?week=1");
   assert.match(await monday.innerText(),/Completed/);assert(!/Completed/.test(await thursday.innerText()));
   await thursday.click();
   await page.waitForURL("**/workouts/"+template.id+"?week=1&day=4");
   await page.getByRole("button",{name:"Start Workout",exact:true}).click();
   await page.getByRole("button",{name:"Mark set 1 complete",exact:true}).click();
   await page.getByRole("button",{name:"Minimize rest timer"}).click();
   await page.getByRole("button",{name:"Finish Workout",exact:true}).click();
   const save2=page.waitForResponse(res=>res.url()===origin+"/api/workouts/log"&&res.request().method()==="POST");
   await page.getByRole("dialog",{name:"Finish workout"}).getByRole("button",{name:"Complete & Save Workout"}).click();
   const two=await save2;assert.equal(two.status(),200,await two.text());const second=await two.json();assert.notEqual(first.id,second.id);
   const rows=await prisma.workoutSession.findMany({where:{programAssignmentId:assignment.id,weekNumber:1},include:{results:true}});
   assert.equal(rows.length,3);assert.equal(rows.find(r=>r.id===second.id)?.sourceDayNumber,4);
   assert.deepEqual(rows.find(r=>r.id===legacy.id),legacy,"ambiguous historic row and exercise result stay intact");
   assert.deepEqual(rows.find(r=>r.id===first.id),firstRow,"later occurrence leaves first result untouched");
   const edit=await context.request.post(origin+"/api/workouts/log",{data:{...base,sourceDayNumber:1}});
   assert.equal(edit.status(),200,await edit.text());assert.equal((await edit.json()).id,first.id);
   const edited=await prisma.workoutSession.findUniqueOrThrow({where:{id:first.id}});
   assert.equal(edited.completedAt.toISOString(),firstRow.completedAt.toISOString(),"editing a completed workout preserves the original completion timestamp");
   await page.getByRole("button",{name:"Review / Edit Workout Log",exact:true}).waitFor();
   await page.goto(origin+"/workouts?week=1");assert.match(await monday.innerText(),/Completed/);assert.match(await thursday.innerText(),/Completed/);
   console.log("PASS repeated workout: actual browser logs for two source weekdays, moved day retained, old client request denied, historical row and earlier log unchanged");
  }finally{await page.close();}
 }finally{await prisma.program.delete({where:{id:program.id}});await prisma.client.delete({where:{id:client.id}});}
}
