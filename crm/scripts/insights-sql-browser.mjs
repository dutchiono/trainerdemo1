import assert from "node:assert/strict";
import { verifyInsightsDataBrowser } from "./insights-data-browser.mjs";

export async function verifyInsightsSql({ origin, prisma, org, outsiderOrg, owner, outsideOwner, trainer, admin, coach, adminBrowser, assistantBrowser, trainerBrowser, outsideBrowser, athleteBrowser, browser }) {
  const local = await prisma.program.create({ data: { organizationId: org.id, createdById: owner.id, name: "Insights fixture" } });
  const outside = await prisma.program.create({ data: { organizationId: outsiderOrg.id, createdById: outsideOwner.id, name: "Unrelated insights fixture" } });
  const people = [];
  const anonymous = await browser.newContext();
  const endpoint = origin + "/api/insights/sql";
  const count = 'SELECT "type", COUNT(*) AS count FROM "ProgramAssignmentEvent" GROUP BY "type" ORDER BY count DESC';
  const ask = (c, sql) => c.request.post(endpoint, { data: { sql } });
  const expect = async (request, status) => {
    const response = await request;
    assert.equal(response.status(), status, await response.text());
    return response.json();
  };
  try {
    for (const [workspace, program, by, assignedTrainerId, type, n] of [
      [org, local, owner, trainer.id, "INSIGHTS_ASSIGNED", 2],
      [org, local, owner, admin.id, "INSIGHTS_WORKSPACE", 1],
      [outsiderOrg, outside, outsideOwner, outsideOwner.id, "INSIGHTS_OTHER_WORKSPACE", 1],
    ]) {
      const client = await prisma.client.create({ data: { organizationId: workspace.id, assignedTrainerId, firstName: "Insights", lastName: type } });
      people.push(client.id);
      await prisma.programAssignment.create({ data: {
        programId: program.id,
        clientId: client.id,
        assignedById: by.id,
        startsOn: new Date("2026-12-20T00:00:00Z"),
        events: { create: Array.from({ length: n }, () => ({ type })) },
      } });
    }
    await expect(ask(anonymous, count), 403);
    await expect(ask(athleteBrowser, count), 403);
    const full = { columns: ["type", "count"], rows: [["INSIGHTS_ASSIGNED", "2"], ["INSIGHTS_WORKSPACE", "1"]], truncated: false };
    assert.deepEqual(await expect(ask(coach, count), 200), full);
    assert.deepEqual(await expect(ask(adminBrowser, count), 200), full);
    assert.deepEqual((await expect(ask(trainerBrowser, count), 200)).rows, [["INSIGHTS_ASSIGNED", "2"]]);
    assert.deepEqual((await expect(ask(outsideBrowser, count), 200)).rows, [["INSIGHTS_OTHER_WORKSPACE", "1"]]);
    assert.deepEqual((await expect(ask(adminBrowser, count.replace("GROUP BY", "WHERE type = 'INSIGHTS_UNKNOWN' GROUP BY")), 200)).rows, []);
    assert.deepEqual(await expect(ask(adminBrowser, count + " LIMIT 1;"), 200), { ...full, rows: full.rows.slice(0, 1), truncated: true });
    assert.deepEqual((await expect(ask(adminBrowser, 'SELECT status, COUNT(*) AS count FROM "ProgramAssignment" GROUP BY status'), 200)).rows, [["ACTIVE", "2"]]);
    await expect(ask(adminBrowser, 'SELECT * FROM "User"'), 400);
    await expect(ask(adminBrowser, count + " LIMIT 501"), 400);

    await adminBrowser.addInitScript((id) => {
      localStorage.setItem("trainer-workspace-guide-v2:" + id + ":trainer", "yes");
    }, admin.id);
    const page = await adminBrowser.newPage();
    try {
      await page.goto(origin + "/insights");
      const sql = page.getByRole("region", { name: "Read-only SQL" });
      const result = page.waitForResponse((response) => response.url() === endpoint);
      await sql.getByRole("button", { name: "Run query" }).click();
      assert.equal((await result).status(), 200);
      await sql.getByRole("cell", { name: "INSIGHTS_WORKSPACE", exact: true }).waitFor();
      assert.equal(await sql.getByRole("cell", { name: "INSIGHTS_OTHER_WORKSPACE", exact: true }).count(), 0);
    } finally {
      await page.close();
    }
    await verifyInsightsDataBrowser({ origin, prisma, local, outside, people, coach, adminBrowser, trainerBrowser, assistantBrowser, outsideBrowser, athleteBrowser, anonymous });
  } finally {
    await anonymous.close();
    await prisma.program.deleteMany({ where: { id: { in: [local.id, outside.id] } } });
    await prisma.client.deleteMany({ where: { id: { in: people } } });
  }
}
