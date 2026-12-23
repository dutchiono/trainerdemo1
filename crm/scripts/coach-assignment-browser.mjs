import assert from "node:assert/strict";

export async function verifyCoachAssignmentBrowser({ origin, prisma, org, outsiderOrg, owner, trainer, admin, assistant, athlete, outsider, ownerBrowser, adminBrowser, trainerBrowser, assistantBrowser, outsideBrowser, athleteBrowser, browser, phone }) {
  let fixture, foreignClient, program, inactive;
  const contexts = [];
  try {
    fixture = await prisma.client.create({ data: {
      organizationId: org.id, firstName: "CoachAssignment", lastName: "Fixture", status: "ACTIVE",
    } });
    foreignClient = await prisma.client.create({ data: {
      organizationId: outsiderOrg.id, firstName: "ForeignAssignment", lastName: "Fixture", status: "ACTIVE",
    } });
    inactive = await prisma.user.create({ data: {
      organizationId: org.id, email: "inactive-coach-assignment@example.test", name: "Inactive Assignment Coach",
      role: "TRAINER", isActive: false, passwordHash: "unused-disposable-account",
    } });
    program = await prisma.program.create({ data: { organizationId: org.id, createdById: owner.id, name: "Coach assignment fixture", durationWeeks: 2, status: "ACTIVE" } });
    const assignment = await prisma.programAssignment.create({ data: {
      clientId: fixture.id, programId: program.id, assignedById: owner.id, startsOn: new Date("2026-01-01T12:00:00Z"), status: "ACTIVE",
    } });
    const startsAt = new Date(Date.now() + 30 * 86_400_000);
    const appointment = await prisma.calendarEvent.create({ data: {
      organizationId: org.id, clientId: fixture.id, trainerId: owner.id, createdById: owner.id,
      title: "Assignment fixture appointment", startsAt, endsAt: new Date(startsAt.valueOf() + 3600_000),
    } });
    const log = await prisma.dailyCoachingLog.create({ data: {
      clientId: fixture.id, dayKey: "2026-01-01", itemKey: "fixture-log", assignmentId: assignment.id,
      kind: "HABIT", title: "Fixture habit", target: "1", actual: "1", status: "COMPLETED",
    } });
    const path = origin + "/clients/" + fixture.id;
    const endpoint = origin + "/api/clients/" + fixture.id + "/coach-assignment";
    const patch = (ctx, coachId, expectedCoachId, target = endpoint) => ctx.request.patch(target, { headers: { origin, "sec-fetch-site": "same-origin" }, data: { coachId, expectedCoachId } });
    const newPage = async (ctx, accountId) => {
      const copy = await browser.newContext({ ...phone, storageState: await ctx.storageState() });
      contexts.push(copy);
      await copy.addInitScript(id => localStorage.setItem("trainer-workspace-guide-v2:" + id + ":trainer", "yes"), accountId);
      return copy.newPage();
    };
    const page = await newPage(ownerBrowser, owner.id);
    const ownerSection = page.getByRole("region", { name: "Assigned coach" });
    const picker = ownerSection.getByLabel("Coach", { exact: true });
    const button = ownerSection.getByRole("button", { name: "Save coach assignment", exact: true });
    await page.goto(path);
    await page.getByText("active · No trainer assigned", { exact: true }).waitFor();
    await picker.waitFor();
    assert.equal(await picker.inputValue(), "");
    assert.equal(await button.isEnabled(), false);
    const values = await picker.locator("option").evaluateAll(options => options.map(option => option.value));
    assert(values.includes(owner.id) && values.includes(admin.id) && values.includes(trainer.id));
    for (const id of [outsider.id, assistant.id, athlete.id, inactive.id]) assert(!values.includes(id));

    async function expectPatch(context, coachId, expectedCoachId, status, target) {
      const res = await patch(context, coachId, expectedCoachId, target);
      assert.equal(res.status(), status, await res.text());
    }
    const anonymous = await browser.newContext();
    try { await expectPatch(anonymous, trainer.id, null, 403); } finally { await anonymous.close(); }
    for (const ctx of [trainerBrowser, assistantBrowser, athleteBrowser]) await expectPatch(ctx, trainer.id, null, 403);
    await expectPatch(outsideBrowser, outsider.id, null, 404);
    assert.equal((await ownerBrowser.request.patch(endpoint, { headers: { origin: "https://other.example.test", "sec-fetch-site": "cross-site" }, data: { coachId: trainer.id, expectedCoachId: null } })).status(), 403);
    await expectPatch(ownerBrowser, trainer.id, null, 404, origin + "/api/clients/" + foreignClient.id + "/coach-assignment");
    for (const id of [outsider.id, assistant.id, athlete.id, inactive.id, "nonexistent-coach"]) await expectPatch(ownerBrowser, id, null, 400);
    assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: fixture.id } })).assignedTrainerId, null);

    await picker.selectOption(trainer.id);
    await button.click();
    await ownerSection.getByText("Coach assigned: " + trainer.name + ".", { exact: true }).waitFor();
    await page.getByText("active · " + trainer.name, { exact: true }).waitFor();
    assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: fixture.id } })).assignedTrainerId, trainer.id);
    await page.reload();
    await picker.waitFor();
    assert.equal(await picker.inputValue(), trainer.id);

    const roster = await newPage(ownerBrowser, owner.id);
    await roster.goto(origin + "/clients");
    await roster.getByRole("row").filter({ hasText: "CoachAssignment Fixture" }).getByText(trainer.name, { exact: true }).waitFor();

    const staffPage = await newPage(trainerBrowser, trainer.id);
    await staffPage.goto(path);
    await staffPage.getByText("active · " + trainer.name, { exact: true }).waitFor();
    assert.equal(await staffPage.getByRole("region", { name: "Assigned coach" }).count(), 0);

    const adminPage = await newPage(adminBrowser, admin.id);
    await adminPage.goto(path);
    const adminSection = adminPage.getByRole("region", { name: "Assigned coach" });
    await adminSection.getByLabel("Coach", { exact: true }).selectOption(admin.id);
    await adminSection.getByRole("button", { name: "Save coach assignment", exact: true }).click();
    await adminPage.getByText("active · " + admin.name, { exact: true }).waitFor();

    // An old page cannot unknowingly overwrite the new assignment.
    await picker.selectOption(owner.id);
    await button.click();
    await ownerSection.getByText(/Another coach assignment was saved/).waitFor();
    assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: fixture.id } })).assignedTrainerId, admin.id);
    await ownerSection.getByRole("button", { name: "Reload client" }).click();
    await page.getByText("active · " + admin.name, { exact: true }).waitFor();
    await picker.waitFor();
    assert.equal(await picker.inputValue(), admin.id);
    await picker.selectOption("");
    await button.click();
    await ownerSection.getByText("Client is now unassigned.", { exact: true }).waitFor();
    await page.getByText("active · No trainer assigned", { exact: true }).waitFor();
    await page.reload();
    await picker.waitFor();
    assert.equal(await picker.inputValue(), "");

    // Idempotent saves don't add a fourth history entry; historical coaching records don't move.
    await expectPatch(ownerBrowser, null, null, 200);
    assert.deepEqual(await prisma.programAssignment.findUniqueOrThrow({ where: { id: assignment.id } }), assignment);
    assert.deepEqual(await prisma.calendarEvent.findUniqueOrThrow({ where: { id: appointment.id } }), appointment);
    assert.deepEqual(await prisma.dailyCoachingLog.findUniqueOrThrow({ where: { id: log.id } }), log);
    assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: foreignClient.id } })).assignedTrainerId, null);
    const history = await prisma.auditEvent.findMany({ where: { organizationId: org.id, entityId: fixture.id, action: "client.coach_assignment.updated" }, orderBy: { createdAt: "asc" } });
    assert.equal(history.length, 3);
    assert.deepEqual(history.map(event => [event.actorId, event.metadata]), [
      [owner.id, { previousCoachId: null, coachId: trainer.id }],
      [admin.id, { previousCoachId: trainer.id, coachId: admin.id }],
      [owner.id, { previousCoachId: admin.id, coachId: null }],
    ]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    if (fixture) {
      await prisma.auditEvent.deleteMany({ where: { organizationId: org.id, entityId: fixture.id } });
      await prisma.calendarEvent.deleteMany({ where: { clientId: fixture.id } });
      await prisma.client.delete({ where: { id: fixture.id } });
    }
    if (program) await prisma.program.delete({ where: { id: program.id } });
    if (inactive) await prisma.user.delete({ where: { id: inactive.id } });
    if (foreignClient) await prisma.client.delete({ where: { id: foreignClient.id } });
  }
}
