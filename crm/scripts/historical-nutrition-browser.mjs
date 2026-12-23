import assert from "node:assert/strict";

/** Real athlete Nutrition view, disposable DB only. Current personal override
 * was already saved in the trainer UI. Seed earlier recorded data to test a
 * week crossing that revision without manipulating system time. */
export async function verifyHistoricalNutritionBrowser({ athlete, prisma, origin, clientId, assignmentId, today, report }) {
  const shift = (day,n) => new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
  const sunday = shift(today,-new Date(today+"T12:00:00Z").getUTCDay());
  const current = await prisma.nutritionPlan.findUniqueOrThrow({where:{clientId}});
  assert.equal(current.carbsGrams,160);
  const { id, createdAt, updatedAt, ...historyData } = current;
  const newLogs=[];
  let revisionId;
  try {
    if (today > sunday) {
      const older = new Date(shift(sunday,-2)+"T12:00:00Z");
      // Match the synthetic earlier history to an actual earlier plan creation.
      // Explicit timestamp prevents the fixture from changing the live target.
      await prisma.nutritionPlan.update({where:{clientId},data:{createdAt:older,updatedAt}});
      revisionId=(await prisma.nutritionPlanHistory.create({data:{
        ...historyData, createdAt:older, carbsGrams:250,
      }})).id;
      newLogs.push(await prisma.dailyCoachingLog.create({data:{
        clientId,assignmentId,dayKey:shift(today,-1),itemKey:"metric:carbsGrams",kind:"NUTRITION",
        title:"Carbs",target:"245 g",actual:"200",status:"COMPLETED",
      }}));
    }
    // A prior target logged today must not mark the replacement as logged.
    newLogs.push(await prisma.dailyCoachingLog.create({data:{
      clientId,assignmentId,dayKey:today,itemKey:"metric:carbsGrams",kind:"NUTRITION",
      title:"Carbs",target:"248 g",actual:"210",status:"COMPLETED",
    }}));
    await athlete.goto(origin+"/coaching?section=nutrition");
    const card=athlete.getByTestId("weekly-nutrition-carbsGrams");
    await card.waitFor();
    const ranges=await card.locator("dd").evaluateAll(entries=>entries.map(el=>({
      from:el.dataset.nutritionFrom,through:el.dataset.nutritionThrough,text:el.textContent,
    })));
    const valueFor=day=>ranges.find(range=>range.from<=day && day<=range.through)?.text;
    assert.match(valueFor(today) || "",/160 g/,"Today's weekly target matches current personal setting");
    assert(!valueFor(today)?.includes("248 g"),"Earlier today's log is not today's active target");
    if (today>sunday) {
      assert.match(valueFor(shift(today,-1)) || "",/245 g/,"Latest recorded past target outranks reconstructed plan");
      assert(!valueFor(shift(today,-1))?.includes("200 g"),"Actual amount is not a target");
      if (shift(today,-1)>sunday) assert.match(valueFor(sunday) || "",/250 g/,"Unlogged earlier day uses its historical personal revision");
    }
    const row=athlete.locator("li").filter({has:athlete.getByText("Carbs",{exact:true})});
    await row.getByText("Target: 160 g",{exact:true}).waitFor();
    await row.getByText(/Earlier log: Target: 248 g/).waitFor();
    for (const saved of newLogs) assert.deepEqual(await prisma.dailyCoachingLog.findUniqueOrThrow({where:{id:saved.id}}),saved);
    report("weekly nutrition preserves prior revision and recorded target; today's earlier log remains distinct");
  } finally {
    if(newLogs.length) await prisma.dailyCoachingLog.deleteMany({where:{id:{in:newLogs.map(row=>row.id)}}});
    if(revisionId) await prisma.nutritionPlanHistory.delete({where:{id:revisionId}});
    // Only restore timestamp metadata changed by this disposable fixture.
    if(today>sunday) await prisma.nutritionPlan.update({where:{clientId},data:{createdAt,updatedAt}});
  }
}
