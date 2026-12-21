import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Called only from the disposable browser walkthrough, after applying the reminder-delivery migration. */
export async function verifyReminderInsightsBrowser({ origin, prisma, organizationId, outsideOrganizationId, adminBrowser, outsideBrowser, trainerBrowser, athleteBrowser }) {
  const suffix = randomUUID();
  const now = Date.now();
  const at = (hours) => new Date(now - hours * 3_600_000);
  const dayKey = at(0).toISOString().slice(0,10);
  const userIds = [], clientIds = [], auditIds = [];
  const createClient = async (org, label) => {
    const u = await prisma.user.create({ data: {
      organizationId: org, email: `reminders-${label}-${suffix}@example.test`, name: label,
      role: "CLIENT", passwordHash: "fixture-no-sign-in",
    } });
    userIds.push(u.id);
    const client = await prisma.client.create({ data: { organizationId: org, userId: u.id, firstName: label, lastName: "Reminder fixture", status: "ACTIVE" } });
    clientIds.push(client.id);
    return { ...client, userId: u.id };
  };
  const record = (person, { status, key, also = [], opened = false }) => prisma.reminderDelivery.create({ data: {
    organizationId: person.organizationId, userId: person.userId, deviceId: suffix, dedupeKey: key,
    kind: "PROGRAM", status, acceptedAt: status === "ACCEPTED" ? at(1) : null,
    openedAt: opened ? at(0.5) : null, createdAt: at(1.1), targets: [
      { kind: "HABIT", clientId: person.id, assignmentId: null, dayKey, itemKey: key }, ...also,
    ],
  } });
  const log = (person, itemKey, createdAt) => prisma.dailyCoachingLog.create({ data: {
    clientId: person.id, dayKey, itemKey, title: "Synthetic habit", kind: "HABIT", status: "COMPLETED", createdAt,
  } });
  async function withPage(context, work) {
    const page = await context.newPage();
    try { await work(page); } finally { await page.close(); }
  }
  const assertRow = async (panel, heading, values) => {
    const row = panel.getByRole("rowheader", { name: heading, exact: true }).locator("..");
    await row.or(panel.getByText("Reminder reporting is unavailable.", { exact: false })).waitFor();
    assert.equal(await panel.getByText("Reminder reporting is unavailable.", { exact: false }).count(), 0, "real report must render; check fixture PostgreSQL logs");
    assert.deepEqual(await row.getByRole("cell").allTextContents(), values);
  };
  try {
    const local = await createClient(organizationId, "Local");
    const outside = await createClient(outsideOrganizationId, "Outside");
    await prisma.reminderPushDevice.create({ data: { userId: local.userId, endpoint: `https://example.test/never-send/${suffix}`, p256dh: "fixture", auth: "fixture", timeZone: "UTC" } });
    await record(local, { status: "ACCEPTED", key: "new-completion", opened: true, also: [
      { kind: "CHECK_IN", clientId: local.id, weekOf: dayKey },
      { kind: "HABIT", clientId: local.id, assignmentId: null, dayKey, itemKey: "new-completion" },
    ] });
    const secondWeek = new Date(now - 7 * 86_400_000).toISOString().slice(0, 10);
    await record(local, { status: "ACCEPTED", key: "preexisting" });
    await record(local, { status: "ACCEPTED", key: "first-check-in", also: [
      { kind: "CHECK_IN", clientId: local.id, weekOf: secondWeek },
    ] });
    await record(local, { status: "FAILED", key: "failed-attempt" });
    await record(outside, { status: "ACCEPTED", key: "outside-result" });
    await log(local, "new-completion", at(0.25));
    await log(local, "preexisting", at(2));
    await log(local, "failed-attempt", at(0.25));
    await log(outside, "outside-result", at(0.25));
    // An old check-in can have a new submittedAt after editing. Only the immutable first submission counts.
    for (const [weekOf, initialAt] of [[dayKey, at(2)], [secondWeek, at(0.25)]]) {
      const checkIn = await prisma.checkIn.create({ data: {
        clientId: local.id, submittedAt: at(0.25), weekOf: new Date(weekOf + "T12:00:00Z"),
      } });
      const audit = await prisma.auditEvent.create({ data: {
        organizationId, action: "check_in.submitted", entityType: "CheckIn", entityId: checkIn.id, createdAt: initialAt,
      } });
      auditIds.push(audit.id);
    }
    await withPage(adminBrowser, async (page) => {
      await page.goto(origin + "/insights");
      const panel = page.getByRole("region", { name: "Reminder activity", exact: true });
      await assertRow(panel, "All reminders", ["3","1","2"]);
      await assertRow(panel, "Habits", ["3","1","1"]);
      await assertRow(panel, "Check-ins", ["2","1","1"]);
      await assertRow(panel, "Appointments", ["0","0","Not measured"]);
      await page.goto(origin + "/clients/" + local.id);
      const detail = page.getByRole("region", { name: "Program reminders", exact: true });
      await detail.getByText("Devices opted in:", { exact: false }).waitFor();
      assert.match(await detail.innerText(), /Devices opted in:\s*1\./);
      await detail.getByRole("link", { name: "Check what’s due today" }).click();
      await detail.getByText("Due now:", { exact: false }).waitFor();
      await page.goto(origin + "/clients/" + outside.id);
      assert.equal(await page.getByRole("region", { name: "Program reminders", exact: true }).count(), 0);
    });
    await withPage(outsideBrowser, async (page) => {
      await page.goto(origin + "/insights");
      await assertRow(page.getByRole("region", { name: "Reminder activity", exact: true }), "All reminders", ["1","0","1"]);
    });
    for (const context of [trainerBrowser, athleteBrowser]) await withPage(context, async (page) => {
      await page.goto(origin + "/insights");
      assert.equal(await page.getByRole("region", { name: "Reminder activity", exact: true }).count(), 0);
      await page.goto(origin + "/clients/" + local.id);
      assert.equal(await page.getByRole("region", { name: "Program reminders", exact: true }).count(), 0);
    });
    console.log("PASS reminder reporting: accepted/opened/completed distinctions, unique multi-target totals, preexisting/failed exclusions, per-client visibility and tenant boundaries");
  } finally {
    await prisma.auditEvent.deleteMany({ where: { id: { in: auditIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}
