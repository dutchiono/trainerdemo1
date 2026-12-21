import assert from "node:assert/strict";

const tabs = ["templates", "assignments", "customizations", "history", "check-ins", "workouts", "logs"];
const region = (page) => page.getByRole("region", { name: "Data browser", exact: true });

export async function verifyInsightsDataBrowser({
  origin, prisma, local, outside, people, coach, adminBrowser,
  trainerBrowser, assistantBrowser, outsideBrowser, athleteBrowser, anonymous,
}) {
  const marker = "INSIGHTS_WORKSPACE";
  const outsiderMarker = "INSIGHTS_OTHER_WORKSPACE";
  const day = new Date("2026-12-20T00:00:00Z");
  for (const [clientId, program] of [[people[1], local], [people[2], outside]]) {
    const a = await prisma.programAssignment.findFirstOrThrow({
      where: { programId: program.id, clientId }, select: { id: true, assignedById: true },
    });
    await prisma.assignedRoutine.create({
      data: { programAssignmentId: a.id, type: "HABIT", name: "Data Browser Test Habit",
        items: { create: { title: "Data Browser Test Item", target: "10 minutes" } } },
    });
    await prisma.programAssignmentOverride.create({
      data: { programAssignmentId: a.id, category: "HABIT", field: "target", value: "10 minutes",
        createdById: a.assignedById, effectiveOn: day },
    });
    await prisma.workoutSession.create({
      data: { programAssignmentId: a.id, scheduledFor: day, status: "COMPLETED" },
    });
    await prisma.checkIn.create({ data: { clientId, weekOf: day, submittedAt: day } });
    await prisma.dailyCoachingLog.create({
      data: { clientId, assignmentId: a.id, dayKey: "2026-12-20", itemKey: "data-browser-fixture",
        kind: "HABIT", title: "Data Browser Test Item", status: "COMPLETED" },
    });
  }

  async function withPage(context, check) {
    const page = await context.newPage();
    try { await check(page); } finally { await page.close(); }
  }
  async function requireScopedText(section, own, other) {
    await section.getByText(own, { exact: false }).first().waitFor();
    assert.equal(await section.getByText(other, { exact: false }).count(), 0);
  }

  await withPage(adminBrowser, async (page) => {
    await page.goto(origin + "/insights");
    const data = region(page);
    await requireScopedText(data, local.name, outside.name);
    for (const tab of tabs) await data.locator('a[href="/insights?data=' + tab + '"]').first().waitFor();
    for (const tab of tabs.slice(1)) {
      await data.locator('a[href="/insights?data=' + tab + '"]').first().click();
      await page.waitForURL((url) => url.pathname === "/insights" && url.searchParams.get("data") === tab);
      await requireScopedText(data, marker, outsiderMarker);
    }
    await page.goto(origin + "/insights?data=customizations&view=routines");
    await requireScopedText(data, marker, outsiderMarker);
    await data.getByRole("cell", { name: "Data Browser Test Habit", exact: true }).waitFor();
    await data.getByRole("link", { name: "Assigned workout items" }).click();
    await data.getByText("No records on this page.").waitFor();
  });

  await withPage(coach, async (page) => {
    await page.goto(origin + "/insights?data=assignments");
    await requireScopedText(region(page), marker, outsiderMarker);
  });
  await withPage(outsideBrowser, async (page) => {
    await page.goto(origin + "/insights?data=assignments");
    await requireScopedText(region(page), outsiderMarker, marker);
  });

  for (const context of [trainerBrowser, assistantBrowser, athleteBrowser, anonymous]) {
    await withPage(context, async (page) => {
      await page.goto(origin + "/insights?data=assignments");
      await region(page).waitFor({ state: "hidden" });
      assert.equal(await region(page).count(), 0);
    });
  }
  console.log("PASS Data browser: admin and owner coaching records, all tabs, isolated workspaces, no trainer/assistant/athlete access");
}
