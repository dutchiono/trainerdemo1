import assert from "node:assert/strict";

export async function verifyHabitAssignmentOnboarding({ origin, browser, phone, adminContext, otherContext, prisma, organizationId, adminId, athlete, password }) {
  const name = "QA first-login habit template";
  const habit = "QA first-login assigned habit";
  const client = await prisma.client.create({ data: { organizationId, userId: athlete.id, assignedTrainerId: adminId, firstName: "First-login", lastName: "Habits", email: athlete.email, status: "ACTIVE" } });
  const template = await prisma.program.create({ data: {
    organizationId, createdById: adminId, kind: "HABIT", status: "ACTIVE", durationWeeks: 2, name,
    routines: { create: Array.from({ length: 14 }, (_, dayOffset) => ({
      organizationId, name: "QA habit day " + (dayOffset + 1), dayOffset,
      items: { create: { type: "HABIT", title: habit, target: "10 minutes" } },
    })) },
  } });
  const existing = await prisma.onboardingTemplate.findUnique({ where: { organizationId }, select: { id: true } });
  const onboarding = existing ? null : await prisma.onboardingTemplate.create({ data: { organizationId, content: { billing: { enabled: false } } } });
  const athleteContext = await browser.newContext(phone);
  const coach = await adminContext.newPage();
  let view = await athleteContext.newPage();
  const other = await otherContext.newPage();
  const privacy = view.getByRole("switch", { name: "Optional coaching data" });
  async function openToday(canLog) {
    await view.goto(origin + "/dashboard");
    await view.getByRole("button", { name: /^(View|Start|Resume) today's plan$/ }).click();
    await view.getByText(habit, { exact: true }).first().waitFor();
    const log = view.getByLabel("Actual or note (optional)", { exact: true });
    if (canLog) await log.waitFor();
    else {
      assert.equal(await log.count(), 0);
      await view.getByText(/Optional daily logging is off/).waitFor();
    }
  }
  async function checkSchedule(signed) {
    await view.goto(origin + "/coaching?section=habits");
    const schedule = view.locator("section").filter({ has: view.getByRole("heading", { name: "Habit schedule", exact: true }) });
    await schedule.locator("summary").filter({ hasText: habit }).click();
    await schedule.getByText(/10 minutes/).first().waitFor();
    await view.getByText("Onboarding: " + (signed ? "Signed" : "Pending"), { exact: true }).waitFor();
  }
  try {
    await coach.goto(origin + "/client-editor");
    await coach.getByRole("button", { name: "New client program", exact: true }).click();
    await coach.locator('select[name="clientId"]').selectOption(client.id);
    await coach.locator('select[name="habitProgramId"]').selectOption(template.id);
    const assigned = coach.waitForResponse(r => r.url() === origin + "/api/workouts/assign" && r.request().method() === "POST");
    await coach.getByRole("button", { name: "Create client program", exact: true }).click();
    const response = await assigned;
    assert.equal(response.status(), 201, await response.text());
    const { id } = await response.json();
    await coach.getByRole("row").filter({ hasText: "First-login Habits" }).getByText("Habits: " + name, { exact: true }).waitFor();
    assert.equal(await prisma.assignedRoutineItem.count({ where: { assignedRoutine: { programAssignmentId: id }, title: habit } }), 14);
    assert.equal(await prisma.onboardingAgreement.count({ where: { clientId: client.id } }), 0);

    await athleteContext.addInitScript(id => localStorage.setItem("trainer-workspace-guide-v2:" + id + ":athlete", "yes"), athlete.id);
    await view.goto(origin + "/login");
    await view.getByLabel("Email", { exact: true }).fill(athlete.email);
    await view.getByLabel("Password", { exact: true }).fill(password);
    await view.getByRole("button", { name: "Sign in", exact: true }).click();
    await view.waitForURL(url => url.pathname === "/dashboard" || url.pathname === "/onboarding");

    await view.goto(origin + "/profile");
    await view.getByRole("link", { name: "Complete ›", exact: true }).waitFor();
    assert.equal(await privacy.getAttribute("aria-checked"), "false");
    console.log("OBSERVED Profile direct habit row (before onboarding): " + Boolean(await view.getByText(habit, { exact: true }).count()));
    await openToday(false);
    await checkSchedule(false);
    console.log("PASS assigned habit is visible on Today and Coaching while onboarding is pending and logging consent is off");

    const loaded = view.waitForResponse(r => r.url() === origin + "/api/onboarding?clientId=" + client.id && r.status() === 200);
    await view.goto(origin + "/onboarding");
    await (await loaded).finished();
    // Let the onboarding loader apply server-backed state before editing fields.
    await view.waitForLoadState("networkidle");
    await view.getByLabel("Type your name to acknowledge").fill("First-login Habits");
    const boxes = await view.getByRole("checkbox").all();
    assert.equal(boxes.length, 5);
    for (const box of boxes) await box.check();
    await view.getByRole("button", { name: "Continue", exact: true }).click();
    if (await view.getByRole("heading", { name: "Acknowledged by First-login Habits" }).count() === 0) {
      const review = view.getByRole("button", { name: /^\d+\. Review$/ });
      await review.click();
    }
    await view.getByRole("heading", { name: "Acknowledged by First-login Habits" }).waitFor();
    await view.getByRole("button", { name: "Submit onboarding", exact: true }).click();
    await view.getByRole("heading", { name: "Onboarding saved", exact: true }).waitFor();
    assert.equal(await prisma.onboardingAgreement.count({ where: { clientId: client.id } }), 1);
    await openToday(false);
    await checkSchedule(true);

    await view.goto(origin + "/profile");
    await view.getByRole("link", { name: "View signed ›", exact: true }).waitFor();
    assert.equal(await privacy.getAttribute("aria-checked"), "false");
    await privacy.click();
    await view.getByText("Optional coaching data is on.", { exact: true }).waitFor();
    // Verify the persisted preference in a fresh tab, independent of the profile refresh.
    assert((await prisma.client.findUniqueOrThrow({ where: { id: client.id }, select: { optionalCoachingDataOptInAt: true } })).optionalCoachingDataOptInAt);
    const profile = view;
    view = await athleteContext.newPage();
    await profile.close();
    await openToday(true);
    await checkSchedule(true);
    assert.equal(await prisma.dailyCoachingLog.count({ where: { clientId: client.id } }), 0);

    await other.goto(origin + "/coaching?section=habits");
    assert.equal(await other.getByText(habit, { exact: false }).count(), 0);
    await other.goto(origin + "/dashboard");
    const otherPlan = other.getByRole("button", { name: /^(View|Start|Resume) today's plan$/ });
    if (await otherPlan.count()) await otherPlan.click();
    assert.equal(await other.getByText(habit, { exact: false }).count(), 0);
    console.log("PASS onboarding and optional logging are separate; a different athlete cannot see the assigned habit");
  } finally {
    await Promise.all([coach.close(), other.close(), athleteContext.close()]);
    if (onboarding) await prisma.onboardingTemplate.delete({ where: { id: onboarding.id } });
    await prisma.client.delete({ where: { id: client.id } });
    await prisma.program.delete({ where: { id: template.id } });
  }
}
