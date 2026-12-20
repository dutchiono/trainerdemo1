import assert from "node:assert/strict";

export async function verifySyntheticTestAthlete({origin, prisma, coach, trainer, outsider, athlete, ordinaryClientId}) {
  const endpoint = origin + "/api/test-athletes";
  const post = (context, data, source=origin) => context.request.post(endpoint,{data,headers:{origin:source}});
  for (const context of [trainer, outsider, athlete]) {
    assert.equal((await context.request.get(endpoint)).status(),403);
    assert.equal((await post(context,{action:"create",name:"Denied test fixture"})).status(),403);
  }
  const ordinary = await prisma.client.findUniqueOrThrow({where:{id:ordinaryClientId}});
  assert.equal((await post(coach,{action:"open",id:ordinary.id})).status(),404);
  assert.equal((await post(coach,{action:"archive",id:ordinary.id})).status(),404);
  assert.equal((await post(coach,{action:"create",name:"Denied origin fixture"},"https://outside.example.test")).status(),403);
  const beforeUsers=await prisma.user.count();
  const response=await post(coach,{action:"create",name:"Disposable synthetic finish"});
  assert.equal(response.status(),201,await response.text());
  const {athlete:item}=await response.json();
  const client=await prisma.client.findUniqueOrThrow({where:{id:item.id}});
  assert.equal(client.status,"INACTIVE");
  for(const key of ["userId","email","phone","stripeCustomerId","assignedTrainerId"]) assert.equal(client[key],null);
  assert.equal(await prisma.user.count(),beforeUsers);
  assert.equal(await prisma.auditEvent.count({where:{organizationId:client.organizationId,entityId:client.id,action:"athlete.test_fixture.created.v1"}}),1);
  const made=await coach.request.post(origin+"/api/programs",{data:{kind:"HABIT",name:"Synthetic test plan",durationWeeks:2}});
  assert.equal(made.status(),201,await made.text());
  const program=await made.json();
  const attach=(context,extra={})=>context.request.post(origin+"/api/workouts/assign",{headers:{origin},data:{
    clientId:item.id,testAccountId:item.id,habitProgramId:program.id,startsOn:new Date().toISOString().slice(0,10),...extra,
  }});
  assert.equal((await attach(trainer)).status(),403);
  assert.equal((await attach(coach,{testAccountId:ordinary.id})).status(),403);
  assert.equal((await attach(coach,{clientId:ordinary.id})).status(),403);
  assert.equal((await attach(coach,{testAccountId:undefined})).status(),403);
  const assigned=await attach(coach);
  assert.equal(assigned.status(),201,await assigned.text());
  const assignmentId=(await assigned.json()).id;
  assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:assignmentId}})).status,"ACTIVE");
  const legacy=await trainer.request.get(origin+"/api/view-mode/client?clientId="+item.id,{maxRedirects:0});
  assert.equal(new URL(legacy.headers()["location"]).pathname,"/clients");
  await coach.addCookies([
    {name:"trainer_view_mode",value:"client",url:origin},
    {name:"trainer_preview_client",value:item.id,url:origin},
  ]);
  const p=await coach.newPage();
  try {
    await p.goto(origin+"/dashboard");
    assert.equal(await p.getByText("Disposable synthetic finish",{exact:false}).count(),0,"ordinary cookie cannot activate a test");
    const open=await post(coach,{action:"open",id:item.id});
    assert.equal(open.status(),200,await open.text());
    assert.deepEqual(await open.json(),{href:"/dashboard"});
    const cookie=(await coach.cookies(origin)).find(cookie=>cookie.name==="trainer_test_athlete_v1");
    assert(cookie?.httpOnly);
    await trainer.addCookies([{name:cookie.name,value:cookie.value,url:origin}]);
    const wrong=await trainer.newPage();
    try {
      await wrong.goto(origin+"/dashboard");
      assert.equal(await wrong.getByText("Disposable synthetic finish",{exact:false}).count(),0,"signed cookie is bound to the coach principal");
    } finally {
      await wrong.close();
      await trainer.clearCookies({name:cookie.name});
    }
    await p.goto(origin+"/dashboard");
    await p.getByText("Disposable synthetic finish",{exact:false}).first().waitFor();
    const session=await coach.request.get(origin+"/api/auth/session");
    assert.equal((await session.json()).user.role,"OWNER","preview never impersonates an athlete login");
    assert.equal((await coach.request.post(origin+"/api/onboarding/billing/start",{data:{clientId:client.id}})).status(),403);
    assert.equal((await coach.request.post(origin+"/api/client-access/request",{data:{email:"no-delivery@example.test",purpose:"RESET"}})).status(),403);
    assert.equal((await coach.request.get(origin+"/api/onboarding?clientId="+ordinary.id)).status(),403);
    assert.equal((await post(coach,{action:"archive",id:item.id})).status(),403,"read-only preview cannot archive");
    assert.deepEqual(await (await post(coach,{action:"close"})).json(),{href:"/test-accounts"});
    assert(! (await coach.cookies(origin)).some(cookie=>cookie.name==="trainer_test_athlete_v1"));
    assert.equal((await post(coach,{action:"archive",id:item.id})).status(),200);
    assert.equal((await post(coach,{action:"open",id:item.id})).status(),404);
    assert.equal((await attach(coach)).status(),403);
    const reopen=await coach.request.post(origin+"/api/program-assignments/"+assignmentId+"/status",{
      data:{status:"ACTIVE"},headers:{origin},
    });
    assert.equal(reopen.status(),403,"Archived test plan cannot be revived through ordinary assignment status");
    assert.equal((await prisma.programAssignment.findUniqueOrThrow({where:{id:assignmentId}})).status,"CANCELLED");
    assert.deepEqual(await prisma.client.findUnique({where:{id:item.id}}),client,"archiving writes a marker, never deletes or changes client data");
    assert.deepEqual(await prisma.client.findUnique({where:{id:ordinary.id}}),ordinary);
    assert.equal(await prisma.invoice.count({where:{clientId:item.id}}),0);
  } finally {
    await post(coach,{action:"close"});
    await p.close();
  }
}
