import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";

export async function verifyClientLifecycle({origin,prisma,org,admin,adminContext,athlete,athleteContext,timezone,loginAthlete}) {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const plus=(day,n)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const sunday=plus(today,-new Date(today+"T12:00:00Z").getUTCDay());
  const prior=plus(sunday,-6), next=plus(sunday,7);
  const fixture=await prisma.client.create({data:{organizationId:org.id,userId:athlete.id,firstName:"Lifecycle",lastName:"Fixture",status:"ACTIVE",optionalCoachingDataOptInAt:new Date()}});
  const ids=[];
  const coach=await adminContext.newPage(), view=await athleteContext.newPage();
  async function post(path,data,status) {
    const response=await adminContext.request.post(origin+path,{data});assert.equal(response.status(),status,await response.text());return response.json();
  }
  async function workout(name) {
    const {id}=await post("/api/workouts/programs",{name,description:"Disposable",durationWeeks:4},201);ids.push(id);
    await post("/api/workouts/programs/"+id+"/revision",{name,durationWeeks:4,phaseName:"Lifecycle phase",phaseStage:"START",startWeek:1,endWeek:4,trackKey:"STANDARD",workouts:[{name:name+" Session",dayLabel:"Daily",scheduledDays:[1,2,3,4,5,6,7],sessionFocus:"Full Body",exercises:[{movement:"Lifecycle movement",sets:"1",reps:"8"}]}]},200);
    return id;
  }
  async function habits(name,title) {
    const {id}=await prisma.program.create({data:{organizationId:org.id,createdById:admin.id,kind:"HABIT",status:"ACTIVE",durationWeeks:4,name,routines:{create:Array.from({length:28},(_,dayOffset)=>({organizationId:org.id,name:title,dayOffset,items:{create:{type:"HABIT",title,target:"10 minutes"}}}))}}});
    ids.push(id);return id;
  }
  try {
    await loginAthlete();
    const firstWorkout=await workout("Lifecycle Workout One"), nextWorkout=await workout("Lifecycle Workout Two");
    const firstHabit=await habits("Lifecycle Habit One","Lifecycle read");
    const nextHabit=await habits("Lifecycle Habit Two","Lifecycle sunlight");
    const nutrition=await prisma.program.create({data:{organizationId:org.id,createdById:admin.id,kind:"NUTRITION",status:"ACTIVE",durationWeeks:4,name:"Lifecycle Nutrition",nutritionDefaults:{caloriesTarget:2200,proteinGrams:180,carbsGrams:120,fatGrams:65,waterOunces:90}}});
    ids.push(nutrition.id);
    const nextNutrition=await prisma.program.create({data:{organizationId:org.id,createdById:admin.id,kind:"NUTRITION",status:"ACTIVE",durationWeeks:4,name:"Lifecycle Nutrition Two",nutritionDefaults:{caloriesTarget:2200,proteinGrams:180,carbsGrams:150,fatGrams:65,waterOunces:90}}});ids.push(nextNutrition.id);
    await adminContext.addInitScript(id=>localStorage.setItem("trainer-workspace-guide-v2:"+id+":trainer","yes"),admin.id);
    await athleteContext.addInitScript(id=>localStorage.setItem("trainer-workspace-guide-v2:"+id+":athlete","yes"),athlete.id);
    await coach.goto(origin+"/clients");
    const row=coach.getByRole("row").filter({hasText:"Lifecycle Fixture"});
    await row.getByRole("link",{name:"Manage coach & programs"}).click();
    const region=coach.getByRole("region",{name:"Assigned coach"});
    await region.getByLabel("Coach",{exact:true}).selectOption(admin.id);
    await region.getByRole("button",{name:"Save coach assignment",exact:true}).click();
    await region.getByText("Coach assigned: "+admin.name+".",{exact:true}).waitFor();
    const form=coach.locator("form").filter({has:coach.getByLabel("Workout template",{exact:true})});
    await form.waitFor();assert.equal(await form.getByLabel("Program start date").inputValue(),sunday);
    async function assign(kind,id,date) {
      await form.getByLabel(kind+" template",{exact:true}).selectOption(id);
      await form.getByLabel("Program start date").fill(date);
      const req=coach.waitForResponse(r=>r.url()===origin+"/api/workouts/assign"&&r.request().method()==="POST");
      await form.getByRole("button",{name:"Assign program",exact:true}).click();
      const response=await req;assert.equal(response.status(),201,await response.text());
      const result=await response.json();
      await form.getByText("Program assigned.",{exact:true}).waitFor();
      return result.id;
    }
    const workoutId=await assign("Workout",firstWorkout,prior);
    const habitId=await assign("Habit",firstHabit,prior);
    const nutritionId=await assign("Nutrition",nutrition.id,plus(sunday,-7));
    await view.goto(origin+"/dashboard");
    await view.getByText("Lifecycle Workout One Session",{exact:true}).first().waitFor();
    await view.getByRole("button",{name:/^(View|Start|Resume) today's plan$/}).click();
    const habitRow=view.locator("li").filter({hasText:"Lifecycle read"});
    const carbRow=view.locator("li").filter({has:view.getByText("Carbs",{exact:true})});
    await habitRow.getByText("Target: 10 minutes",{exact:true}).waitFor();
    await carbRow.getByText("Target: 120 g",{exact:true}).waitFor();
    await habitRow.getByLabel("Actual or note (optional)",{exact:true}).waitFor();
    await habitRow.getByRole("combobox",{name:"Status",exact:true}).selectOption("COMPLETED");
    await habitRow.getByRole("button",{name:"Save",exact:true}).click();
    await habitRow.getByText("Saved",{exact:true}).waitFor();
    await carbRow.getByLabel("Actual (g)",{exact:true}).fill("119");
    await carbRow.getByRole("button",{name:"Log amount",exact:true}).click();
    await carbRow.getByText("Saved amount: 119 g",{exact:true}).waitFor();
    const logs=await prisma.dailyCoachingLog.findMany({where:{clientId:fixture.id,dayKey:today}});
    assert(logs.some(log=>log.assignmentId===habitId&&log.title==="Lifecycle read"));
    assert(logs.some(log=>log.assignmentId===nutritionId&&log.itemKey==="metric:carbsGrams"));
    await coach.goto(origin+"/client-editor");
    const programRow=coach.getByRole("row").filter({hasText:"Lifecycle Fixture"}).filter({hasText:"Lifecycle Workout One"});
    await programRow.getByRole("link",{name:"Assign another program / coach"}).click();
    const nextWorkoutId=await assign("Workout",nextWorkout,next);
    const nextHabitId=await assign("Habit",nextHabit,today);
    const nextNutritionId=await assign("Nutrition",nextNutrition.id,today);
    const onboardingResponse=await athleteContext.request.get(origin+"/api/onboarding?clientId="+fixture.id);
    assert.equal(onboardingResponse.status(),200);
    assert.equal((await onboardingResponse.json()).billingContext.assignedProgram.name,"Lifecycle Workout One + Lifecycle Nutrition Two + Lifecycle Habit Two");
    await view.goto(origin+"/dashboard");
    await view.getByText("Lifecycle Workout One Session",{exact:true}).first().waitFor();
    await view.getByRole("button",{name:/^(View|Start|Resume) today's plan$/}).click();
    await view.getByText("Lifecycle sunlight",{exact:true}).first().waitFor();
    const nextCarbs=view.locator("li").filter({has:view.getByText("Carbs",{exact:true})});
    await nextCarbs.getByText("Target: 150 g",{exact:true}).waitFor();
    await nextCarbs.getByText(/Earlier log: Target: 120 g · Actual: 119 g/).waitFor();
    await nextCarbs.getByText("Not logged",{exact:true}).waitFor();
    assert.equal(await view.locator("li").filter({hasText:"Lifecycle read"}).filter({has:view.getByRole("combobox",{name:"Status",exact:true})}).count(),0);
    assert.equal(await prisma.dailyCoachingLog.count({where:{clientId:fixture.id,dayKey:today}}),logs.length);
    assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:workoutId}})).status,"ACTIVE");
    await coach.reload();
    await coach.getByRole("region",{name:"Client programs"}).getByText(/Next:/).waitFor();
    const history = coach.locator("#program-history");
    await history.locator("article").filter({hasText:"Lifecycle Habit One"}).getByText("Past program",{exact:true}).waitFor();
    await history.locator("article").filter({hasText:"Lifecycle Habit One"}).getByText(/Habit: replaced/).waitFor();
    await history.locator("article").filter({hasText:"Lifecycle Habit Two"}).getByText("Current",{exact:true}).waitFor();
    await history.locator("article").filter({hasText:"Lifecycle Workout Two"}).getByText("Upcoming",{exact:true}).waitFor();
    console.log("PASS client profile status reflects effective pillar ownership rather than the stored ACTIVE flag");
    assert.equal(await prisma.programAssignment.count({where:{clientId:fixture.id}}),6);
    await view.goto(origin+"/workouts");
    await view.getByText("Next workout program",{exact:true}).waitFor();
    await view.getByText("Lifecycle Workout Two",{exact:true}).waitFor();
    const queuedMonday=plus(next,1);
    const queuedNutritionId=await assign("Nutrition",nutrition.id,queuedMonday);
    const queuedHabitId=await assign("Habit",firstHabit,queuedMonday);
    // Use the exact server resolver with a disposable DB and deterministic clock.
    assert.equal(process.env.DATABASE_URL,"postgresql://qa:qa@127.0.0.1:55461/trainer_walk");
    const require=createRequire(import.meta.url), {registerHooks}=require("node:module");
    const marker=registerHooks({resolve(specifier,context,nextResolve){return specifier==="server-only"?{url:pathToFileURL(require.resolve("next/dist/compiled/server-only/empty.js")).href,shortCircuit:true}:nextResolve(specifier,context);}});
    let getClientWorkspaceData;
    try {({getClientWorkspaceData}=await import("../src/lib/client-experience.ts"));} finally {marker.deregister();}
    const asOf=day=>getClientWorkspaceData({organizationId:org.id,userId:athlete.id,role:"CLIENT",previewClientId:null,now:new Date(day+"T17:00:00Z")});
    const before=await asOf(plus(next,-1));assert.equal(before.programData.workoutAssignmentId,workoutId);
    const sundayView=await asOf(next);assert.equal(sundayView.programData.nutritionAssignmentId,nextNutritionId);
    assert(sundayView.programData.routinesByDate[next].some(item=>item.assignmentId===nextHabitId));
    assert.equal(sundayView.programData.nutritionTargetsByDate[queuedMonday].carbsGrams,120);
    assert(sundayView.programData.routinesByDate[queuedMonday].some(item=>item.assignmentId===queuedHabitId));
    const oldTemplate=await prisma.assignedWorkoutTemplate.findFirstOrThrow({where:{programAssignmentId:workoutId}});
    const previousSession=await prisma.workoutSession.create({data:{programAssignmentId:workoutId,assignedWorkoutTemplateId:oldTemplate.id,status:"COMPLETED",weekNumber:1,completedAt:new Date(prior+"T17:00:00Z")}});
    const after=await asOf(plus(next,1));assert.equal(after.programData.workoutAssignmentId,nextWorkoutId);
    assert.equal((await prisma.workoutSession.findUniqueOrThrow({where:{id:previousSession.id}})).programAssignmentId,workoutId);
    assert(after.programData.routinesByDate[after.todayKey].some(item=>item.assignmentId===queuedHabitId));
    assert.equal(after.programData.nutritionAssignmentId,queuedNutritionId);
    const ended=await asOf(plus(next,28));assert.equal(ended.programData?.workoutAssignmentId??null,null);
    assert.equal(await prisma.dailyCoachingLog.count({where:{clientId:fixture.id,dayKey:today}}),logs.length);
    const archived=await prisma.programAssignment.create({data:{clientId:fixture.id,programId:firstWorkout,assignedById:admin.id,startsOn:new Date(plus(prior,-35)+"T12:00:00Z"),endsOn:new Date(plus(prior,-7)+"T12:00:00Z"),status:"COMPLETED"}});
    const archivedTemplate=await prisma.assignedWorkoutTemplate.create({data:{programAssignmentId:archived.id,phaseName:"History",endWeek:1,name:"Lifecycle archived session",dayLabel:"Monday",scheduledDays:[1],sessionFocus:"Fixture",exercises:{create:{movement:"Lifecycle archived movement"}}}});
    const archivedSession=await prisma.workoutSession.create({data:{programAssignmentId:archived.id,assignedWorkoutTemplateId:archivedTemplate.id,status:"COMPLETED",weekNumber:1,completedAt:new Date(plus(prior,-30)+"T17:00:00Z")}});
    await view.goto(origin+"/profile");
    await view.getByRole("link",{name:/Lifecycle archived session/}).click();
    await view.locator("#workout-history-"+archivedSession.id+"[open]").waitFor();
    await view.goto(origin+"/roadmap");
    await view.getByRole("heading",{name:"Your phase calendar"}).waitFor();
    const roster=await adminContext.newPage();
    try {
      await roster.goto(origin+"/client-editor",{waitUntil:"domcontentloaded",timeout:30000});
      const oldHabit=roster.getByRole("row").filter({hasText:"Lifecycle Fixture"}).filter({hasText:"Lifecycle Habit One"});
      await oldHabit.getByText("Past program",{exact:true}).waitFor({timeout:15000});
      await oldHabit.getByText("Habit: replaced",{exact:true}).waitFor({timeout:15000});
      console.log("PASS coach roster distinguishes replaced and current plans");
    } finally { await roster.close(); }
  } finally {
    await Promise.all([coach.close(),view.close()]);
    await prisma.auditEvent.deleteMany({where:{organizationId:org.id,OR:[{entityId:fixture.id},{entityId:{in:(await prisma.programAssignment.findMany({where:{clientId:fixture.id},select:{id:true}})).map(row=>row.id)}}]}});
    await prisma.client.delete({where:{id:fixture.id}});
    await prisma.program.deleteMany({where:{id:{in:ids}}});
  }
  const {verifyWorkoutRollover}=await import("./workout-rollover-browser.mjs");
  await verifyWorkoutRollover({origin,prisma,org,admin,adminContext,athlete,athleteContext,timezone,loginAthlete});
}
