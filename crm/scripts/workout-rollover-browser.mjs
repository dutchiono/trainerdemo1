import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";

// Real browser links plus deterministic server clock on the disposable DB.
export async function verifyWorkoutRollover({origin,prisma,org,admin,adminContext,athlete,athleteContext,timezone,loginAthlete}) {
  assert.equal(process.env.DATABASE_URL,"postgresql://qa:qa@127.0.0.1:55461/trainer_walk");
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const plus=(day,n)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const sunday=plus(today,-new Date(today+"T12:00:00Z").getUTCDay());
  const monday=plus(sunday,1), wednesday=plus(sunday,3), thursday=plus(sunday,4), friday=plus(sunday,5);
  const client=await prisma.client.create({data:{organizationId:org.id,userId:athlete.id,firstName:"Rollover",lastName:"Fixture",status:"ACTIVE"}});
  const programIds=[]; const assignmentIds=[];
  const page=await athleteContext.newPage();
  async function post(path,data,status) {
    const response=await adminContext.request.post(origin+path,{data});assert.equal(response.status(),status,await response.text());return response.json();
  }
  async function build(name,day,start) {
    const {id}=await post("/api/workouts/programs",{name,description:"Disposable",durationWeeks:4},201);programIds.push(id);
    await post("/api/workouts/programs/"+id+"/revision",{name,durationWeeks:4,phaseName:"Rollover phase",phaseStage:"START",startWeek:1,endWeek:4,trackKey:"STANDARD",workouts:[{name:name+" session",dayLabel:"Weekly",scheduledDays:[day],sessionFocus:"Full Body",exercises:[{movement:"Rollover movement",sets:"1",reps:"8"}]}]},200);
    const {id:assignmentId}=await post("/api/workouts/assign",{clientId:client.id,workoutProgramId:id,startsOn:start},201);
    assignmentIds.push(assignmentId);
    return prisma.programAssignment.findUniqueOrThrow({where:{id:assignmentId},include:{assignedWorkoutTemplates:{include:{exercises:true}}}});
  }
  try {
    await loginAthlete();
    const first=await build("Rollover first",1,plus(sunday,-7));
    const second=await build("Rollover next",5,thursday);
    const oldTemplate=first.assignedWorkoutTemplates[0], nextTemplate=second.assignedWorkoutTemplates[0];
    const saved=await prisma.workoutSession.create({data:{programAssignmentId:first.id,assignedWorkoutTemplateId:oldTemplate.id,status:"COMPLETED",weekNumber:2,completedAt:new Date(monday+"T17:00:00Z")}});
    const require=createRequire(import.meta.url),{registerHooks}=require("node:module");
    const marker=registerHooks({resolve(specifier,context,nextResolve){return specifier==="server-only"?{url:pathToFileURL(require.resolve("next/dist/compiled/server-only/empty.js")).href,shortCircuit:true}:nextResolve(specifier,context);}});
    let getClientWorkspaceData;
    try {({getClientWorkspaceData}=await import("../src/lib/client-experience.ts"));} finally{marker.deregister();}
    const asOf=(date,weekNumber)=>getClientWorkspaceData({organizationId:org.id,userId:athlete.id,role:"CLIENT",previewClientId:null,now:new Date(date+"T17:00:00Z"),weekNumber});
    function assertMixed(workspace) {
      const slots=workspace.workoutCalendar.currentWeekSlots;
      const old=slots.find(slot=>slot.dateKey===monday).workouts[0];
      const next=slots.find(slot=>slot.dateKey===friday).workouts[0];
      assert.equal(old.assignmentId,first.id);assert.equal(old.weekNumber,2);assert.equal(old.session.id,saved.id);assert.equal(old.status,"COMPLETED");
      assert.equal(next.assignmentId,second.id);assert.equal(next.weekNumber,1);assert.equal(next.template.id,nextTemplate.id);
      assert.equal(next.session,null);
    }
    const before=await asOf(wednesday);assert.equal(before.programData.workoutAssignmentId,first.id);assertMixed(before);
    const after=await asOf(friday);assert.equal(after.programData.workoutAssignmentId,second.id);assertMixed(after);
    assert.equal(after.workoutCalendar.currentWeekSlots.find(slot=>slot.isToday).workouts[0].status,"TODAY");
    const following=await asOf(wednesday,3);
    assert.equal(following.workoutCalendar.requestedWeekSlots.find(slot=>slot.dateKey===plus(friday,7)).workouts[0].weekNumber,2);

    // Real browser in the current week must show both plans and link the
    // non-current plan's card to the date-specific read-only detail.
    await page.goto(origin+"/workouts");
    const oldLink=page.getByRole("link",{name:/Rollover first session/});
    const nextLink=page.getByRole("link",{name:/Rollover next session/});
    await oldLink.waitFor();await nextLink.waitFor();
    assert.match(await oldLink.getAttribute("href"),/week=2/);
    assert.match(await nextLink.getAttribute("href"),/week=1/);
    const viewOld=today>=thursday;
    const cross=viewOld?oldLink:nextLink;
    const date=viewOld?monday:friday;
    assert.match(await cross.getAttribute("href"),new RegExp("date="+date));
    await cross.click();
    await page.getByText(/Read-only schedule/).waitFor();
    await page.getByRole("heading",{name:viewOld?"Rollover first session":"Rollover next session",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/Start Workout|Resume Workout|Review \/ Edit Workout Log/i}).count(),0);
    if(viewOld)await page.getByRole("region",{name:"Saved workout log"}).waitFor();
    const wrong=await athleteContext.request.get(origin+"/workouts/"+nextTemplate.id+"?week=1&date="+monday+"&mode=log");
    assert.equal(wrong.status(),404);
    // The old Monday-based calendar and the new Sunday-based calendar
    // still project their actual dates and preserve the original old session.
    await prisma.programAssignment.update({where:{id:first.id},data:{startsOn:new Date(plus(sunday,-6)+"T12:00:00Z"),templateSnapshot:{...first.templateSnapshot,weekStartsSunday:false}}});
    assertMixed(await asOf(wednesday));assertMixed(await asOf(friday));
    // A one-day gap does not pretend the future plan is active, but the
    // calendar still contains the previous completion and next workout.
    await prisma.programAssignment.update({where:{id:first.id},data:{endsOn:new Date(plus(sunday,2)+"T12:00:00Z")}});
    const gap=await asOf(wednesday);assert.equal(gap.programData,null);assertMixed(gap);
    assert.equal(await prisma.workoutSession.count({where:{programAssignmentId:{in:assignmentIds}}}),1);
    assert.equal((await prisma.workoutSession.findUniqueOrThrow({where:{id:saved.id}})).programAssignmentId,first.id);
    console.log("PASS mixed workout weeks show both effective owners, actual source weeks, safe cross-plan links, completed history and inactive-day gap");
  } finally {
    await page.close();
    await prisma.auditEvent.deleteMany({where:{organizationId:org.id,OR:[{entityId:client.id},{entityId:{in:assignmentIds}}]}});
    await prisma.client.delete({where:{id:client.id}});
    await prisma.program.deleteMany({where:{id:{in:programIds}}});
  }
}
