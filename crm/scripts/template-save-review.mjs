import assert from "node:assert/strict";

/** Only invoked by the guarded, disposable synthetic pilot walkthrough. */
export async function verifyTemplateSaveReview({ page, prisma, origin, organizationId, timezone, report, openSelectedAthlete, selectedUserId }) {
  const responseJSON = async (response, expected) => {
    assert.equal(response.status(), expected, await response.text());
    return response.json();
  };
  const post = (path, data, expected = 200) =>
    page.request.post(origin + path, { data, headers: { origin } }).then(r => responseJSON(r, expected));
  const makeRoutineTemplate = async (type, name) => {
    const program = await post("/api/programs", { kind: type, name, durationWeeks: 4 }, 201);
    const routine = await post("/api/program-routines", {
      action: "createRoutine", programId: program.id, type, name: name + " Daily",
      week: 1, day: 1, everyWeek: true, daily: true,
    });
    return { program, routine: { ...routine, name: name + " Daily" } };
  };
  const fixtureClient = (name) => prisma.client.create({ data: {
    organizationId, status: "ACTIVE", firstName: name, lastName: "Reviewfixture",
    ...(name === "Selected" ? { userId: selectedUserId } : {}),
  } });
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const shift = (date, days) => {
    const d = new Date(date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const start = shift(today, -3);
  const effective = shift(today, 1);
  // New assignments start calendar weeks on Sunday but keep ISO day codes
  // (Mon=0 through Sun=6) in their stored offsets. Compute expected fixture
  // dates independently so Sunday/Monday transitions do not fake a due task.
  const weekday = day => new Date(day + "T12:00:00Z").getUTCDay();
  const sunday = day => shift(day,-weekday(day));
  const offsetForDate = (starts,day) => Math.round((Date.parse(sunday(day)+"T12:00:00Z")-Date.parse(sunday(starts)+"T12:00:00Z"))/(7*86400000))*7+(weekday(day)+6)%7;
  const dateForOffset = (starts,offset) => shift(sunday(starts),Math.floor(offset/7)*7+(offset%7+1)%7);
  const futureOffsets=(starts,first)=>Array.from({length:28},(_,i)=>i).filter(i=>dateForOffset(starts,i)>=first && dateForOffset(starts,i)>=starts);
  const startOffset = offsetForDate(start,start);
  const offset = offsetForDate(start,effective);
  const nextOffset = offsetForDate(start,shift(effective,1));
  const loggedOffset = offsetForDate(start,shift(effective,2));
  const assign = (client, ids) => post("/api/workouts/assign", { ...ids, clientId: client.id, startsOn: start }, 201);
  const dialog = page.getByRole("dialog", { name: "Review template changes", exact: true });
  const expectDialog = async (where) => {
    await dialog.waitFor();
    assert.equal(new URL(page.url()).pathname, where, "Review must stay in the original editor");
    assert.equal(await dialog.getByRole("button", { name: "Discard edits", exact: true }).count(), 1);
    assert.equal(await dialog.getByRole("button", { name: "Save changes", exact: true }).count(), 1);
    assert.equal(await dialog.getByRole("checkbox").count(), 0, "Linked plans sync without a client picker");
    const fits = await dialog.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width > 0;
    });
    assert.equal(fits, true, "Review modal fits the real phone-sized viewport");
  };
  const dismiss = async (name) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const reviewApply = async (expectedTitle, expectedImpact) => {
    const preview = dialog.getByRole("region", { name: "Change preview", exact: true });
    if (expectedTitle) await preview.getByText(expectedTitle, { exact: false }).first().waitFor();
    else await preview.waitFor();
    if (expectedImpact) await preview.getByText(expectedImpact).waitFor();
    assert.equal(await preview.getByText(/Selected Reviewfixture|Unselected Reviewfixture/).count(), 0, "Preview exposes no client identities");
    assert.equal(await dialog.getByRole("button", { name: "Save changes", exact: true }).isEnabled(), true);
  };
  const confirm = async () => dismiss("Save changes");
  const assignedItems = (id) => prisma.assignedRoutineItem.findMany({
    where: { assignedRoutine: { programAssignmentId: id } },
    include: { assignedRoutine: true }, orderBy: { id: "asc" },
  });
  const sourceItems = (id) => prisma.routineItem.findMany({ where: { routineId: id }, orderBy: { id: "asc" } });
  const editTemplate = async (path, program, routine) => {
    await page.goto(origin + path);
    await page.getByRole("combobox", { name: "Template", exact: true }).selectOption(program.id);
    const card = page.getByRole("region", { name: routine.name, exact: true });
    await card.waitFor();
    return card;
  };
  const addViaUI = async (card, kind, title, target) => {
    await card.getByLabel(kind === "HABIT" ? "Habit" : "Nutrition item", { exact: true }).fill(title);
    await card.getByLabel("Target", { exact: true }).fill(target);
    await card.getByRole("button", { name: "Add", exact: true }).click();
  };

  const { program: habit, routine: habitRoutine } = await makeRoutineTemplate("HABIT", "QA review habits");
  const selected = await fixtureClient("Selected");
  const untouched = await fixtureClient("Unselected");
  const habitCard = await editTemplate("/habits", habit, habitRoutine);

  // First use the real unassigned editor. Its usual save must not need a review.
  await addViaUI(habitCard, "HABIT", "Mindful breathing", "4 minutes");
  await habitCard.getByText("4 minutes", { exact: true }).waitFor();
  assert.equal(await dialog.count(), 0);
  const [original] = await sourceItems(habitRoutine.id);
  assert.equal(original.title, "Mindful breathing");

  const a = await assign(selected, { habitProgramId: habit.id });
  const b = await assign(untouched, { habitProgramId: habit.id });
  const oldA = await assignedItems(a.id);
  const oldB = await assignedItems(b.id);
  assert.equal(oldA.length, 28);
  assert.equal(oldB.length, 28);
  const currentHabit = await editTemplate("/habits", habit, habitRoutine);

  await addViaUI(currentHabit, "HABIT", "Balance drill draft", "2 minutes");
  await expectDialog("/habits");
  assert.deepEqual(await sourceItems(habitRoutine.id), [original], "Review must not silently commit the new template item");
  await dismiss("Cancel");
  assert.equal(await currentHabit.getByLabel("Habit", { exact: true }).inputValue(), "Balance drill draft");
  assert.deepEqual(await sourceItems(habitRoutine.id), [original]);
  await currentHabit.getByRole("button", { name: "Add", exact: true }).click();
  await expectDialog("/habits");
  await dismiss("Discard edits");
  assert.equal(await currentHabit.getByLabel("Habit", { exact: true }).inputValue(), "");
  assert.deepEqual(await sourceItems(habitRoutine.id), [original], "Discard leaves the saved item untouched");
  assert.deepEqual(await assignedItems(a.id), oldA);
  assert.deepEqual(await assignedItems(b.id), oldB);

  await addViaUI(currentHabit, "HABIT", "Evening reflection", "3 minutes");
  await expectDialog("/habits");
  await reviewApply("Evening reflection", /Saving will update 2 of 2 active plans/);
  // Changing linked plans between preview and confirmation invalidates the entire write.
  const late = await fixtureClient("Afterpreview");
  const latePlan = await assign(late, { habitProgramId: habit.id });
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await dialog.getByRole("alert").filter({ hasText: /change|review|reload|stale/i }).waitFor();
  assert.equal(await dialog.getByRole("button", { name: "Save changes", exact: true }).isEnabled(), true, "Failed commit must release the waiting state");
  assert.deepEqual(await sourceItems(habitRoutine.id), [original], "A stale preview cannot save the template");
  assert.deepEqual(await assignedItems(a.id), oldA, "A stale preview cannot touch an existing plan");
  assert(!(await assignedItems(latePlan.id)).some(item => item.title === "Evening reflection"), "An unreviewed client plan is untouched");
  await dismiss("Cancel");
  await prisma.programAssignment.update({ where: { id: latePlan.id }, data: { status: "CANCELLED" } });
  await currentHabit.getByRole("button", { name: "Add", exact: true }).click();
  await expectDialog("/habits");
  await reviewApply("Evening reflection", /Saving will update 2 of 2 active plans/);
  const dates = dialog.getByRole("region", { name: "Change preview" }).getByText("Show dates", { exact: true });
  await dates.click();
  await dialog.getByText(new RegExp("^" + effective + "(,|$)")).waitFor();
  assert.deepEqual(await assignedItems(a.id), oldA, "Preview must not mutate assigned data");
  assert.deepEqual(await assignedItems(b.id), oldB);
  await confirm();
  await page.getByText("Template saved. Changes scheduled for 2 plans on or after " + effective + ". Today stays unchanged.", { exact: true }).waitFor();
  const habitAthlete = await openSelectedAthlete();
  try {
    await habitAthlete.goto(origin + "/coaching?section=habits");
    const schedule = habitAthlete.locator("section").filter({ has: habitAthlete.getByRole("heading", { name: "Habit schedule", exact: true }) });
    const row = schedule.locator("summary").filter({ hasText: "Evening reflection" });
    await row.waitFor();
    assert.equal(await row.locator("time").getAttribute("datetime"), effective);
    const todayHabits = habitAthlete.locator("section").filter({
      has: habitAthlete.getByRole("heading", { name: "Today’s habits", exact: true }),
    });
    await todayHabits.getByText("Mindful breathing", { exact: true }).waitFor();
    assert.equal(await todayHabits.getByText("Evening reflection", { exact: true }).count(), 0,
      "Tomorrow’s scheduled addition must not appear as a task for today");
    // Bring the same assigned occurrence onto today in the disposable calendar.
    // The athlete route must now offer it, without any template save or reassign.
    const scheduled = (await assignedItems(a.id)).find(item =>
      item.title === "Evening reflection" && item.assignedRoutine.dayOffset === offset);
    assert(scheduled, "The displayed date must come from the saved assignment");
    const routineId = scheduled.assignedRoutine.id;
    await prisma.assignedRoutine.update({ where: { id: routineId }, data: { dayOffset: offsetForDate(start,today) } });
    try {
      await habitAthlete.reload();
      await todayHabits.getByText("Evening reflection", { exact: true }).waitFor();
      assert.equal(await row.locator("time").count(), 0, "A due habit no longer shows a future-date badge");
    } finally {
      await prisma.assignedRoutine.update({ where: { id: routineId }, data: { dayOffset: offset } });
    }
  } finally {
    await habitAthlete.close();
  }
  const after = await assignedItems(a.id);
  const second = after.filter(item => item.title === "Evening reflection");
  assert.deepEqual(second.map(item => item.assignedRoutine.dayOffset).sort((x, y) => x - y),
    futureOffsets(start,effective));
  assert(second.every(item => item.target === "3 minutes" && item.active));
  assert.deepEqual(after.filter(item => item.sourceItemId === original.id), oldA, "Adding a task must not rewrite original scheduled rows");
  const afterB = await assignedItems(b.id);
  assert.deepEqual(afterB.filter(item => item.sourceItemId === original.id), oldB, "Existing rows for the other client do not get replaced");
  assert.deepEqual(afterB.filter(item => item.title === "Evening reflection").map(item => item.assignedRoutine.dayOffset).sort((x, y) => x - y),
    futureOffsets(start,effective), "Both linked clients receive the new habit");
  report("template editor: unassigned habit save, cancel, discard, and one Save to update both linked plans at phone width");

  const originalActive = (dayOffset) => prisma.assignedRoutineItem.findFirstOrThrow({
    where: { sourceItemId: original.id, assignedRoutine: { programAssignmentId: a.id, dayOffset } },
    include: { assignedRoutine: true },
  });
  const originalPast = await originalActive(startOffset);
  const log = await prisma.dailyCoachingLog.create({ data: {
    clientId: selected.id, dayKey: start, itemKey: "fixture-history", assignmentId: a.id,
    kind: "HABIT", title: "Mindful breathing", target: "4 minutes", actual: "4 minutes", status: "COMPLETED",
  } });
  const loggedFuture = await originalActive(loggedOffset);
  const laterLog = await prisma.dailyCoachingLog.create({ data: {
    clientId: selected.id, dayKey: shift(effective, 2), itemKey: 'assigned:' + loggedFuture.id,
    assignmentId: a.id, kind: 'HABIT', title: loggedFuture.title, target: '4 minutes', actual: '4 minutes', status: 'COMPLETED',
  } });
  const custom = await originalActive(offset);
  await prisma.assignedRoutineItem.update({ where: { id: custom.id }, data: { target: "Coach override" } });
  const extra = await prisma.assignedRoutineItem.create({ data: {
    assignedRoutineId: custom.assignedRoutineId, title: "Client custom mobility", target: "2 reps",
  } });
  const sourceArticle = () => currentHabit.locator("article").filter({ hasText: "Mindful breathing" });
  await sourceArticle().getByRole("button", { name: "Edit", exact: true }).click();
  const editItem = currentHabit.getByRole("form", { name: "Edit Mindful breathing", exact: true });
  await editItem.getByLabel("Target", { exact: true }).fill("7 minutes");
  await editItem.getByRole("button", { name: "Save item", exact: true }).click();
  await expectDialog("/habits");
  await reviewApply("Mindful breathing", /Saving will update 2 of 2 active plans/);
  assert.equal((await originalActive(nextOffset)).target, "4 minutes");
  await confirm();
  assert.equal((await originalActive(nextOffset)).target, "7 minutes");
  await sourceArticle().getByText("7 minutes", { exact: true }).waitFor();
  assert.deepEqual(await originalActive(loggedOffset), loggedFuture, "A date already logged is protected even if later than the effective date");
  assert.equal((await originalActive(offset)).target, "Coach override", "Specific coach edits take precedence");
  assert.deepEqual(await originalActive(startOffset), originalPast, "Past rows must remain byte-identical");

  await sourceArticle().getByRole("button", { name: "Remove", exact: true }).click();
  await expectDialog("/habits");
  await reviewApply("Mindful breathing", /Saving will update 2 of 2 active plans/);
  assert.equal((await originalActive(nextOffset)).active, true);
  await confirm();
  const remainingOriginalRows = (await assignedItems(a.id)).filter(item => item.sourceItemId === original.id);
  assert(!remainingOriginalRows.some(item => item.assignedRoutine.dayOffset === nextOffset && item.active));
  assert.equal((await originalActive(offset)).target, "Coach override");
  assert.equal((await originalActive(offset)).active, true);
  assert.deepEqual(await prisma.assignedRoutineItem.findUniqueOrThrow({ where: { id: extra.id } }), extra, "Custom client habit survives template edits and removal");
  assert.deepEqual(await originalActive(startOffset), originalPast);
  assert((await assignedItems(b.id)).some(item => item.title === "Evening reflection" && item.active));
  assert.deepEqual(await prisma.dailyCoachingLog.findUniqueOrThrow({ where: { id: log.id } }), log);
  assert.deepEqual(await originalActive(loggedOffset), loggedFuture);
  assert.deepEqual(await prisma.dailyCoachingLog.findUniqueOrThrow({ where: { id: laterLog.id } }), laterLog);
  report("template target edits and removals affect only eligible future rows and preserve coach overrides and past history");

  const editorPath = "/clients/" + selected.id + "/programs/" + a.id;
  await page.goto(origin + editorPath);
  await page.getByText("Apply template additions", { exact: true }).waitFor();
  await page.getByText("Evening reflection", { exact: true }).first().waitFor();
  report("assigned program still exposes its existing apply entry and displays the newly applied habit");
  const athlete = await openSelectedAthlete();
  await athlete.goto(origin + "/coaching?section=habits");
  const habitSchedule = athlete.locator("section").filter({ has: athlete.getByRole("heading", { name: "Habit schedule", exact: true }) });
  const evening = habitSchedule.locator("summary").filter({ hasText: "Evening reflection" });
  await evening.waitFor();
  await evening.getByText("3 minutes", { exact: true }).waitFor();
  report("the athlete sees the applied habit");

  const { program: nutrition, routine: nutritionRoutine } = await makeRoutineTemplate("NUTRITION", "QA review nutrition");
  await prisma.program.update({ where: { id: nutrition.id }, data: { nutritionDefaults: { proteinGrams: 161, carbsGrams: 205, fatGrams: 66 } } });
  const nutritionStart = shift(today, -2);
  const nutritionLoggedOffset = offsetForDate(nutritionStart,shift(effective,2));
  const na = await post("/api/workouts/assign", { nutritionProgramId: nutrition.id, clientId: selected.id, startsOn: nutritionStart }, 201);
  const nb = await assign(untouched, { nutritionProgramId: nutrition.id });
  const nutritionCard = await editTemplate("/nutrition", nutrition, nutritionRoutine);
  await addViaUI(nutritionCard, "NUTRITION", "After training snack", "1 serving");
  await expectDialog("/nutrition");
  await reviewApply("After training snack", /Saving will update 2 of 2 active plans/);
  assert.deepEqual(await assignedItems(na.id), []);
  await confirm();
  const nutritionRows = await assignedItems(na.id);
  // Reconciliation preserves any day this athlete has already logged, even on another linked schedule.
  assert.deepEqual(nutritionRows.map(item => item.assignedRoutine.dayOffset).sort((x, y) => x - y),
    futureOffsets(nutritionStart,effective).filter(day => day !== nutritionLoggedOffset));
  assert(nutritionRows.every(item => item.title === "After training snack" && dateForOffset(nutritionStart,item.assignedRoutine.dayOffset) >= effective));
  assert.deepEqual((await assignedItems(nb.id)).map(item => item.assignedRoutine.dayOffset).sort((x, y) => x - y),
    futureOffsets(start,effective));
  report("nutrition updates both linked plans using the same one-Save flow");

  const snapshot = () => prisma.programAssignment.findUniqueOrThrow({ where: { id: na.id }, select: { templateSnapshot: true } });
  const macroBefore = await snapshot();
  // Saving already refreshes the active editor; don't race it with a second
  // same-URL navigation (WebKit aborts one navigation). Wait for saved state.
  await nutritionCard.getByText("1 serving", { exact: true }).waitFor();
  await page.waitForFunction(()=>{const field=document.querySelector('input[name="proteinGrams"]');return field&&!field.closest("[inert]");});
  const protein = page.getByLabel("Protein (g)", { exact: true });
  await protein.fill("189");
  assert.equal(await protein.inputValue(), "189");
  const inspectedMacros = page.waitForResponse(response => response.url() === origin + "/api/template-change-review" && response.request().postDataJSON()?.action === "inspect");
  await page.getByRole("button", { name: "Save template targets", exact: true }).click();
  const macroReview = await responseJSON(await inspectedMacros, 200);
  assert.equal(macroReview.linkedPlanCount, 2);
  assert(macroReview.changes.some(change => change.label.includes("189")), "The inspected draft includes the typed target");
  await expectDialog("/nutrition");
  await reviewApply(null, /Saving will update 2 of 2 active plans/);
  await confirm();
  await page.waitForFunction(()=>{const field=document.querySelector('input[name="proteinGrams"]');return field&&field.defaultValue==="189"&&!field.closest("[inert]");});
  assert.equal((await prisma.program.findUniqueOrThrow({ where: { id: nutrition.id } })).nutritionDefaults.proteinGrams, 189);
  assert.deepEqual(await snapshot(), macroBefore, "Effective-dated defaults do not rewrite original snapshots");
  const defaultOverrides = await prisma.programAssignmentOverride.findMany({
    where: { programAssignmentId: { in: [na.id, nb.id] }, category: "NUTRITION_TEMPLATE", field: "proteinGrams" },
  });
  assert.deepEqual(defaultOverrides.map(row => row.programAssignmentId).sort(), [na.id, nb.id].sort());
  assert(defaultOverrides.every(row => row.value?.target === 189 && row.effectiveOn?.toISOString().slice(0, 10) === effective));
  assert.deepEqual(await assignedItems(na.id), nutritionRows);

  await prisma.client.update({ where: { id: selected.id }, data: { optionalCoachingDataOptInAt: new Date() } });
  await page.goto(origin + "/clients/" + selected.id + "#nutrition");
  const coachNutrition = page.getByRole("region", { name: "Today’s nutrition targets", exact: true });
  await coachNutrition.getByText("161 g", { exact: true }).waitFor();
  await coachNutrition.getByText("205 g", { exact: true }).waitFor();
  await coachNutrition.getByText("66 g", { exact: true }).waitFor();
  const nextTargets = page.getByRole("region", { name: "Next nutrition target change", exact: true });
  await nextTargets.getByText("189 g", { exact: true }).waitFor();
  assert.equal(await nextTargets.locator("time").getAttribute("datetime"), effective);
  await page.getByText("Edit this client’s targets", { exact: true }).click();
  await page.getByRole("heading", { name: "Personal nutrition settings", exact: true }).waitFor();
  assert.equal(await page.getByLabel("Protein (g)", { exact: true }).inputValue(), "161");
  assert.equal(await page.getByLabel("Carbs (g)", { exact: true }).inputValue(), "205");
  assert.equal(await page.getByLabel("Fat (g)", { exact: true }).inputValue(), "66");
  await athlete.goto(origin + "/coaching?section=nutrition");
  await athlete.getByTestId("weekly-nutrition-proteinGrams").getByText(/161 g/).waitFor();
  await athlete.getByTestId("weekly-nutrition-carbsGrams").getByText(/205 g/).waitFor();
  await athlete.getByTestId("weekly-nutrition-fatGrams").getByText(/66 g/).waitFor();
  report("coach and athlete show the same effective nutrition targets today, with the reviewed change dated separately");
  // Jon's actual flow: calculated macros are visible, no manual checkbox,
  // and saving must apply them to the existing client plan, not just history.
  await page.getByText("Nutrition calculator and coaching notes", { exact: true }).click();
  await page.getByLabel("Weight (lb)", { exact: true }).fill("230");
  await page.getByRole("button", { name: "Use calculator values", exact: true }).click();
  const fields = [["Calories","caloriesTarget","kcal","Calories"],["Protein (g)","proteinGrams","g","Protein"],["Carbs (g)","carbsGrams","g","Carbs"],["Fat (g)","fatGrams","g","Fat"],["Water (oz)","waterOunces","oz","Water"]];
  const values = {};
  for (const [label,key] of fields) values[key] = Number(await page.getByLabel(label,{exact:true}).inputValue());
  const saveResponse = page.waitForResponse(r => r.url() === origin + "/api/nutrition/" + selected.id && r.request().method() === "PUT");
  await page.getByRole("button",{name:"Save nutrition targets",exact:true}).click();
  const applied = await responseJSON(await saveResponse, 200);
  assert.equal(applied.matchesEffective,true);
  await page.getByText("Nutrition targets saved. Inherited targets continue to follow the template.",{exact:true}).waitFor();
  const saved = await prisma.nutritionPlan.findUniqueOrThrow({where:{clientId:selected.id}});
  assert.equal(saved.coachOverride,true);
  for (const [,key,unit] of fields) {
    assert.equal(saved[key],values[key]);
    await coachNutrition.getByText(values[key]+" "+unit,{exact:true}).first().waitFor();
  }
  await athlete.goto(origin + "/dashboard");
  const guide = athlete.getByRole("dialog");
  await guide.getByRole("button", { name: "Skip guide", exact: true }).click();
  await guide.waitFor({ state: "hidden" });
  await athlete.getByRole("button",{name:/^(Start|View|Resume) today's plan$/}).click();
  for (const [,key,unit,title] of fields) {
    const row = athlete.locator("li").filter({has:athlete.getByText(title,{exact:true})});
    await row.getByText("Target: "+values[key]+" "+unit,{exact:true}).waitFor();
  }
  await athlete.goto(origin + "/coaching?section=nutrition");
  for (const [,key,unit] of fields) await athlete.getByTestId("weekly-nutrition-"+key).getByText(values[key]+" "+unit,{exact:true}).first().waitFor();
  // A deliberate source switch restores inherited values and keeps shared changes.
  for (const [label] of fields) await page.getByRole("button",{name:"Use inherited "+label,exact:true}).click();
  await page.getByRole("button",{name:"Save nutrition targets",exact:true}).click();
  await page.getByText("Nutrition targets saved. Inherited targets continue to follow the template.",{exact:true}).waitFor();
  await coachNutrition.getByText("205 g",{exact:true}).waitFor();
  assert.equal((await prisma.nutritionPlan.findUniqueOrThrow({where:{clientId:selected.id}})).coachOverride,false);
  await athlete.goto(origin + "/coaching?section=nutrition");
  await athlete.getByTestId("weekly-nutrition-proteinGrams").getByText(/161 g/).waitFor();
  await athlete.getByTestId("weekly-nutrition-carbsGrams").getByText(/205 g/).waitFor();
  report("saving calculator values updates the existing athlete Today and week view; explicit inheritance restores template defaults");
  // Reproduce Jon’s requested flow: edit just the carbs target directly,
  // not a second calculator edit or source-selection screen.
  await page.getByLabel("Carbs (g)", { exact: true }).fill("160");
  await page.getByRole("button", { name: "Save nutrition targets", exact: true }).click();
  await page.getByText("Nutrition targets saved. Inherited targets continue to follow the template.", { exact: true }).waitFor();
  const partlyPersonal = await prisma.nutritionPlan.findUniqueOrThrow({ where: { clientId: selected.id } });
  assert.equal(partlyPersonal.coachOverride, true);
  assert.equal(partlyPersonal.carbsGrams, 160);
  assert.equal(partlyPersonal.proteinGrams, null);
  const revisionCount = await prisma.nutritionPlanHistory.count({ where: { clientId: selected.id } });
  const noOp = page.waitForResponse(r => r.url() === origin + "/api/nutrition/" + selected.id && r.request().method() === "PUT");
  await page.getByRole("button", { name: "Save nutrition targets", exact: true }).click();
  await responseJSON(await noOp, 200);
  assert.equal(await prisma.nutritionPlanHistory.count({ where: { clientId: selected.id } }), revisionCount, "No-op Save does not add a revision");
  await coachNutrition.getByText("160 g", { exact: true }).waitFor();
  await coachNutrition.getByText("161 g", { exact: true }).waitFor();
  await athlete.goto(origin + "/dashboard");
  await athlete.getByRole("button", { name: /^(Start|View|Resume) today's plan$/ }).click();
  await athlete.locator("li").filter({ has: athlete.getByText("Carbs", { exact: true }) }).getByText("Target: 160 g", { exact: true }).waitFor();
  await athlete.goto(origin + "/coaching?section=nutrition");
  await athlete.getByTestId("weekly-nutrition-carbsGrams").getByText(/160 g/).first().waitFor();
  await athlete.getByTestId("weekly-nutrition-proteinGrams").getByText(/161 g/).first().waitFor();
  const { verifyHistoricalNutritionBrowser } = await import("./historical-nutrition-browser.mjs");
  await verifyHistoricalNutritionBrowser({ athlete, prisma, origin, clientId:selected.id, assignmentId:na.id, today, report });
  // Save a real linked template change after the direct custom edit.
  await editTemplate("/nutrition", nutrition, nutritionRoutine);
  const selectedRow = page.getByRole("row").filter({ has: page.getByText("Selected Reviewfixture", { exact: true }) });
  await selectedRow.getByText("160g", { exact: true }).waitFor();
  await selectedRow.getByText("161g", { exact: true }).waitFor();
  await page.getByLabel("Protein (g)", { exact: true }).fill("197");
  await page.getByLabel("Carbs (g)", { exact: true }).fill("265");
  await page.getByRole("button", { name: "Save template targets", exact: true }).click();
  await expectDialog("/nutrition");
  await reviewApply(null, /Saving will update 2 of 2 active plans/);
  await confirm();
  const unchangedPersonal = await prisma.nutritionPlan.findUniqueOrThrow({ where: { clientId: selected.id } });
  assert.equal(unchangedPersonal.carbsGrams, 160);
  assert.equal(unchangedPersonal.proteinGrams, null);
  const dormant = await prisma.programAssignmentOverride.findMany({ where: { programAssignmentId: na.id, category: "NUTRITION_TEMPLATE", field: "carbsGrams" } });
  assert(dormant.some(row => row.value?.target === 265), "A personal target does not freeze the underlying inherited schedule");
  await page.goto(origin + "/clients/" + selected.id + "#nutrition");
  await page.getByRole("region", { name: "Today’s nutrition targets", exact: true }).getByText("160 g", { exact: true }).waitFor();
  await page.getByRole("region", { name: "Next nutrition target change", exact: true }).getByText("197 g", { exact: true }).waitFor();
  await athlete.goto(origin + "/coaching?section=nutrition");
  await athlete.getByTestId("weekly-nutrition-carbsGrams").getByText(/160 g/).first().waitFor();
  // Revert just carbs. Tomorrow's inherited change is retained, not frozen
  // to the original assignment snapshot, and current day's baseline stays.
  await page.getByText("Edit this client’s targets", { exact: true }).click();
  await page.getByRole("button", { name: "Use inherited Carbs (g)", exact: true }).click();
  await page.getByRole("button", { name: "Save nutrition targets", exact: true }).click();
  await page.getByText("Nutrition targets saved. Inherited targets continue to follow the template.", { exact: true }).waitFor();
  await page.getByRole("region", { name: "Today’s nutrition targets", exact: true }).getByText("205 g", { exact: true }).waitFor();
  await page.getByRole("region", { name: "Next nutrition target change", exact: true }).getByText("265 g", { exact: true }).waitFor();
  report("one personal macro wins in Today/week, other macros inherit later shared updates, and per-field reset reveals current inherited schedule");



  const unauthorizedChange = { kind: "HABIT", programId: habit.id, mutation: {
    action: "addItem", routineId: habitRoutine.id, type: "HABIT", title: "Wrong plan must not save", target: "1 minute",
  } };
  const priorWrongPlan = await sourceItems(habitRoutine.id);
  const inspect = await post("/api/template-change-review", { ...unauthorizedChange, action: "inspect" });
  assert.equal(inspect.linkedPlanCount, 2, "Review counts only linked plans");
  const response = await page.request.post(origin + "/api/template-change-review", {
    headers: { origin }, data: { ...unauthorizedChange, action: "commit",
      assignmentIds: [na.id], fromDate: effective, baselineToken: inspect.baselineToken,
    },
  });
  assert.equal(response.status(), 400, await response.text());
  assert.deepEqual(await sourceItems(habitRoutine.id), priorWrongPlan);
  assert.deepEqual(await assignedItems(na.id), nutritionRows);
  report("Save rejects client selection supplied to the automatic sync endpoint without writing anything");

  const legacyActor = await fixtureClient("Legacy");
  const legacy = await assign(legacyActor, { habitProgramId: habit.id });
  await prisma.programAssignment.update({
    where: { id: legacy.id }, data: { templateSnapshot: { version: 1 } },
  });
  const legacyCard = await editTemplate("/habits", habit, habitRoutine);
  const savedBeforeLegacy = await sourceItems(habitRoutine.id);
  await addViaUI(legacyCard, "HABIT", "Legacy review blocked", "1 minute");
  await expectDialog("/habits");
  await dialog.getByRole("note").filter({ hasText: /older active assignment/i }).waitFor();
  const unavailableSave = dialog.getByRole("button", { name: "Save changes", exact: true });
  assert.equal(await unavailableSave.count() === 0 || !(await unavailableSave.isEnabled()), true);
  assert.equal(await dialog.getByRole("region", { name: "Change preview" }).count(), 0);
  await dismiss("Discard edits");
  assert.deepEqual(await sourceItems(habitRoutine.id), savedBeforeLegacy);
  report("legacy live-linked plans show why saving is blocked before a coach can commit");

  const workout = await post("/api/workouts/programs", { name: "QA review workouts", durationWeeks: 4 }, 201);
  await post("/api/workouts/programs/" + workout.id + "/revision", {
    name: "QA review workouts", durationWeeks: 4, phaseName: "Base", phaseStage: "START", startWeek: 1, endWeek: 4,
    trackKey: "STANDARD", workouts: [{ name: "QA review session", dayLabel: "Monday", scheduledDays: [1],
      sessionFocus: "Full Body", exercises: [{ movement: "QA review movement", sets: "1", reps: "8" }] }],
  });
  const wa = await assign(selected, { workoutProgramId: workout.id });
  const wb = await assign(untouched, { workoutProgramId: workout.id });
  const workouts = (id) => prisma.assignedWorkoutTemplate.findMany({
    where: { programAssignmentId: id }, include: { exercises: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" },
  });
  const [oldWorkout] = await workouts(wa.id);
  const [customWorkout] = await workouts(wb.id);
  const customReps = await prisma.assignedWorkoutExercise.update({
    where: { id: customWorkout.exercises[0].id }, data: { reps: "14" },
  });
  const customExercise = await prisma.assignedWorkoutExercise.create({ data: {
    assignedTemplateId: customWorkout.id, movement: "Client custom exercise", sets: "2", reps: "4",
  } });
  const workoutBefore = await workouts(wa.id);
  const customWorkoutBefore = await workouts(wb.id);
  const newMovement = "QA added single leg balance";
  await prisma.exerciseLibraryEntry.create({ data: {
    organizationId, name: newMovement, focus: "QA balance", role: "QA drill",
  } });
  const workoutPath = "/workouts/programs/" + workout.id;
  await page.goto(origin + workoutPath);
  const session = page.locator("article").filter({ has: page.getByPlaceholder("Session name", { exact: true }) });
  const originalExercise = session.locator("details").filter({ has: page.locator("summary").filter({ hasText: "QA review movement" }) }).first();
  await originalExercise.locator("summary").first().click();
  await originalExercise.getByPlaceholder("Sets", { exact: true }).fill("3");
  await originalExercise.getByPlaceholder("Reps", { exact: true }).fill("12");
  await session.getByRole("button", { name: "Add exercise", exact: true }).click();
  const exerciseFocus = session.getByRole("combobox", { name: "Exercise focus", exact: true }).last();
  await exerciseFocus.selectOption("");
  const movement = session.getByRole("textbox", { name: "Exercise 2 movement", exact: true });
  await movement.fill(newMovement);
  await page.getByRole("button", { name: new RegExp(newMovement) }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expectDialog(workoutPath);
  await reviewApply(null, /Saving will update 2 of 2 active plans/);
  assert.deepEqual(await workouts(wa.id), workoutBefore, "Workout preview does not write to the linked plan");
  assert.deepEqual(await workouts(wb.id), customWorkoutBefore);
  await confirm();
  const refreshedWorkouts = await workouts(wa.id);
  const preserved = refreshedWorkouts.find(row => row.id === oldWorkout.id);
  assert.equal(preserved?.exercises.find(exercise => exercise.id === oldWorkout.exercises[0].id)?.reps, "8",
    "Historical workouts retain their original exercise and prescription");
  const nextPlain = refreshedWorkouts.find(row => row.id !== oldWorkout.id && row.exercises.some(exercise => exercise.movement === newMovement));
  assert(nextPlain, "Clean client gets the added exercise on eligible future workouts");
  const plainEdited = nextPlain.exercises.find(exercise => exercise.movement === "QA review movement");
  assert.equal(plainEdited?.sets, "3");
  assert.equal(plainEdited?.reps, "12", "All unmodified prescription fields take the new template values");

  const nextCustom = (await workouts(wb.id)).find(row => row.id !== customWorkout.id && row.exercises.some(exercise => exercise.movement === newMovement));
  assert(nextCustom, "Client with an override still gets the added exercise");
  const customEdited = nextCustom.exercises.find(exercise => exercise.movement === "QA review movement");
  assert.equal(customEdited?.sets, "3", "An untouched field receives the new template value");
  assert.equal(customEdited?.reps, "14", "Only the field the coach customized retains the client-specific value");
  const extraOnFuture = nextCustom.exercises.find(exercise => exercise.movement === customExercise.movement);
  assert.equal(extraOnFuture?.sourceExerciseId, null, "Extra client exercise is not turned into a template exercise");
  assert.equal(extraOnFuture?.sets, customExercise.sets);
  assert.equal(extraOnFuture?.reps, customExercise.reps);
  assert.deepEqual(await prisma.assignedWorkoutExercise.findUniqueOrThrow({ where: { id: customReps.id } }), customReps);
  assert.deepEqual(await prisma.assignedWorkoutExercise.findUniqueOrThrow({ where: { id: customExercise.id } }), customExercise);
  report("both clients receive eligible workout changes while custom reps, extra exercises, and historical prescriptions retain their original values");

  // End-to-end second-session regression. Start the isolated plan today.
  // After save, move only its synthetic start anchor back one week so the
  // already-applied future coverage can be exercised in the real Today view.
  const multi = await post("/api/workouts/programs", {name:"QA same-day sessions", durationWeeks:4}, 201);
  const firstName="QA Morning strength";
  const secondName="QA Evening conditioning";
  const phaseDraft={
    name:"QA same-day sessions",durationWeeks:4,phaseName:"Base",phaseStage:"START",startWeek:1,endWeek:4,trackKey:"STANDARD",
    workouts:[{name:firstName,dayLabel:"Daily",scheduledDays:[1,2,3,4,5,6,7],sessionFocus:"Strength",exercises:[{movement:"QA morning lift",sets:"1",reps:"5"}]}],
  };
  await post("/api/workouts/programs/"+multi.id+"/revision",phaseDraft);
  const sourcePhase=await prisma.workoutPlanRevision.findFirstOrThrow({where:{programId:multi.id,active:true},include:{templates:{include:{exercises:true}}}});
  const [sourceSession]=sourcePhase.templates;
  const active=await post("/api/workouts/assign",{clientId:selected.id, workoutProgramId:multi.id, startsOn:today},201);
  const synced={
    kind:"WORKOUT",programId:multi.id,mutation:{...phaseDraft,revisionId:sourcePhase.id,workouts:[
      {...phaseDraft.workouts[0],sourceId:sourceSession.logicalId||sourceSession.id,exercises:[{...phaseDraft.workouts[0].exercises[0],sourceId:sourceSession.exercises[0].logicalId||sourceSession.exercises[0].id}]},
      {name:secondName,dayLabel:"Daily",scheduledDays:[1,2,3,4,5,6,7],sessionFocus:"Conditioning",exercises:[{movement:"QA evening row",sets:"1",reps:"6"}]},
    ]},
  };
  const multiBaseline=await post("/api/template-change-review",{...synced,action:"inspect"});
  const multiPreview=await post("/api/template-change-review",{...synced,action:"preview",baselineToken:multiBaseline.baselineToken});
  assert.equal(multiPreview.linkedPlanCount,1);
  const multiCommit=await post("/api/template-change-review",{...synced,action:"commit",baselineToken:multiBaseline.baselineToken,previewToken:multiPreview.previewToken});
  assert.equal(multiCommit.applied,1);
  const [firstSession,secondSession]=await Promise.all([firstName,secondName].map(name=>prisma.assignedWorkoutTemplate.findFirstOrThrow({
    where:{programAssignmentId:active.id,name},include:{exercises:true},
  })));
  assert(secondSession.scheduleDayCoverage?.["2"]?.length === 7,"Second workout was actually synced to the assigned athlete");
  // The athlete has already logged the first workout in the same week.
  await prisma.workoutSession.create({data:{programAssignmentId:active.id,assignedWorkoutTemplateId:firstSession.id,weekNumber:2,sourceDayNumber:((new Date(today+"T12:00:00Z").getUTCDay()+6)%7+1),status:"COMPLETED",completedAt:new Date()}});
  await prisma.programAssignment.updateMany({where:{clientId:selected.id,id:{not:active.id}},data:{status:"COMPLETED"}});
  // Keep the synthetic chronology honest: the previously completed workout
  // plan ended before this deliberately backdated replacement began.
  await prisma.programAssignment.update({where:{id:wa.id},data:{startsOn:new Date(shift(today,-14)+"T12:00:00Z"),endsOn:new Date(shift(today,-8)+"T12:00:00Z")}});
  await prisma.programAssignment.update({where:{id:active.id},data:{startsOn:new Date(shift(today,-7)+"T12:00:00Z")}});
  await athlete.goto(origin+"/dashboard");
  // The same athlete already dismissed the guide during the nutrition save case.
  const welcome=athlete.locator('dialog[aria-labelledby="workspace-guide-title"][open]');
  await welcome.waitFor({state:"hidden"});
  await athlete.getByRole("heading",{name:firstName,exact:true}).waitFor();
  const todaySecond=athlete.getByRole("link",{name:"Start workout: "+secondName,exact:true});
  await todaySecond.waitFor();
  assert((await todaySecond.getAttribute("href"))?.includes("/workouts/"+secondSession.id));
  assert.equal(await athlete.getByRole("link",{name:"View workout",exact:true}).count(),1,"Logged first workout only appears once in Today");
  await todaySecond.click();
  await athlete.getByText("QA evening row",{exact:true}).first().waitFor();
  await athlete.goto(origin+"/workouts?week=2");
  const stripDay=athlete.locator(`button[data-training-date="${today}"]`);
  await stripDay.waitFor();
  assert.equal(await stripDay.getAttribute("data-workout-status"),"TODAY","A day with a pending second workout is not presented as complete");
  const dayRow=athlete.locator("#training-day-"+((new Date(today+"T12:00:00Z").getUTCDay()+6)%7+1));
  const weekFirst=dayRow.getByRole("link",{name:new RegExp(firstName)});
  const weekSecond=dayRow.getByRole("link",{name:new RegExp(secondName)});
  await weekFirst.waitFor();
  await weekSecond.waitFor();
  assert.equal(await weekFirst.count(),1);
  assert.equal(await weekSecond.count(),1);
  assert((await weekFirst.getAttribute("href"))?.includes("/workouts/"+firstSession.id));
  await weekSecond.click();
  await athlete.getByText("QA evening row",{exact:true}).first().waitFor();
  const stillLogged=await prisma.workoutSession.findMany({where:{programAssignmentId:active.id}});
  assert.deepEqual(stillLogged.map(x=>[x.assignedWorkoutTemplateId,x.status]),[[firstSession.id,"COMPLETED"]]);
  report("a real synced same-day workout is visible and separately selectable in Today and Week; opening it never duplicates the completed workout");
  const { verifyOffsetTemplateSync } = await import("./offset-template-sync-browser.mjs");
  await verifyOffsetTemplateSync({ page, prisma, origin, organizationId, timezone, report });
}
