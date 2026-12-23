import assert from "node:assert/strict";

export async function verifyClientLifecycle({origin,prisma,org,admin,adminContext,athlete,athleteContext,timezone,loginAthlete}) {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const plus=(day,n)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const sunday=plus(today,-new Date(today+"T12:00:00Z").getUTCDay());
  const prior=plus(sunday,-7), next=plus(sunday,7);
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
      await form.getByRole("button",{name:"Create client program",exact:true}).click();
      const response=await req;assert.equal(response.status(),201,await response.text());
      const result=await response.json();
      await form.getByText("Program assigned.",{exact:true}).waitFor();
      return result.id;
    }
    const workoutId=await assign("Workout",firstWorkout,prior);
    const habitId=await assign("Habit",firstHabit,prior);
    const nutritionId=await assign("Nutrition",nutrition.id,sunday);
    await view.goto(origin+"/dashboard");
    await view.getByText("Lifecycle Workout One Session",{exact:true}).first().waitFor();
    await view.getByRole("button",{name:/^(View|Start|Resume) today's plan$/}).click();
    const habitRow=view.locator("li").filter({hasText:"Lifecycle read"});
    const carbRow=view.locator("li").filter({has:view.getByText("Carbs",{exact:true})});
    await habitRow.getByText("Target: 10 minutes",{exact:true}).waitFor();
    await carbRow.getByText("Target: 120 g",{exact:true}).waitFor();
    await habitRow.getByLabel("Status",{exact:true}).selectOption("COMPLETED");
    await habitRow.getByRole("button",{name:"Save",exact:true}).click();
    await habitRow.getByRole("status").getByText("Saved",{exact:true}).waitFor();
    await carbRow.getByLabel("Actual (g)",{exact:true}).fill("119");
    await carbRow.getByRole("button",{name:"Log amount",exact:true}).click();
    await carbRow.getByText("Saved amount: 119 g",{exact:true}).waitFor();
    const logs=await prisma.dailyCoachingLog.findMany({where:{clientId:fixture.id,dayKey:today}});
    assert(logs.some(log=>log.assignmentId===habitId&&log.title==="Lifecycle read"));
    assert(logs.some(log=>log.assignmentId===nutritionId&&log.itemKey==="metric:carbsGrams"));
    await coach.goto(origin+"/client-editor");
    const programRow=coach.getByRole("row").filter({hasText:"Lifecycle Fixture"}).filter({hasText:"Lifecycle Workout One"});
    await programRow.getByRole("link",{name:"Assign another program / coach"}).click();
    await assign("Workout",nextWorkout,next);
    await assign("Habit",nextHabit,today);
    await view.goto(origin+"/dashboard");
    await view.getByText("Lifecycle Workout One Session",{exact:true}).first().waitFor();
    await view.getByRole("button",{name:/^(View|Start|Resume) today's plan$/}).click();
    await view.getByText("Lifecycle sunlight",{exact:true}).first().waitFor();
    await view.getByText("Target: 120 g",{exact:true}).first().waitFor();
    assert.equal(await view.locator("li").filter({hasText:"Lifecycle read"}).filter({has:view.getByLabel("Status",{exact:true})}).count(),0);
    assert.equal(await prisma.dailyCoachingLog.count({where:{clientId:fixture.id,dayKey:today}}),logs.length);
    assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:workoutId}})).status,"ACTIVE");
    await coach.reload();
    await coach.getByRole("region",{name:"Client programs"}).getByText(/Next:/).waitFor();
    assert.equal(await prisma.programAssignment.count({where:{clientId:fixture.id}}),5);
  } finally {
    await Promise.all([coach.close(),view.close()]);
    await prisma.auditEvent.deleteMany({where:{organizationId:org.id,OR:[{entityId:fixture.id},{entityId:{in:(await prisma.programAssignment.findMany({where:{clientId:fixture.id},select:{id:true}})).map(row=>row.id)}}]}});
    await prisma.client.delete({where:{id:fixture.id}});
    await prisma.program.deleteMany({where:{id:{in:ids}}});
  }
}
