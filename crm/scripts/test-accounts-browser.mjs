import assert from "node:assert/strict";

/** Call only from the guarded pilot runner, with a signed-in synthetic owner. */
export async function verifyTestAccountsBrowser({ page, prisma, origin, expectedCoachEmail }) {
  assert.equal(origin, "http://127.0.0.1:3121", "The test account walkthrough uses the disposable Trainer app");
  assert(expectedCoachEmail.endsWith("@example.test"), "Use a synthetic owner identity");
  const usersBefore = await prisma.user.count();
  const initialSession = await page.request.get(origin + "/api/auth/session").then(result => result.json());
  assert.equal(initialSession.user.email, expectedCoachEmail);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/habits");
  const menu = page.getByText("Menu", { exact: true });
  await page.evaluate(() => {
    for (const [name,value] of Object.entries({top:"54px",right:"10px",bottom:"34px",left:"10px"}))
      document.documentElement.style.setProperty("--app-safe-"+name,value);
  });
  const box = await menu.boundingBox();
  assert(box && box.y >= 54, "Trainer menu is below the status bar");
  await menu.click();
  const mobileHeader = page.locator(".trainer-shell > header:visible");
  const lastLink = mobileHeader.locator("nav a").last();
  assert.equal(await lastLink.textContent(), "Test accounts");
  await mobileHeader.getByRole("link", { name: "Test accounts", exact: true }).click();
  await page.waitForURL("**/test-accounts");
  await page.getByRole("heading", { name: "Test accounts", exact: true }).waitFor();

  const testName = "Sample Training Athlete";
  const name = page.getByLabel("Test account name", { exact: true });
  await name.fill(testName);
  assert.equal(await page.locator("input[type=email], input[type=password]").count(), 0, "Test accounts need no credentials");
  const creation = page.waitForResponse(response => response.url() === origin + "/api/test-athletes" &&
    response.request().method() === "POST" && response.request().postDataJSON()?.action === "create");
  await page.getByRole("button", { name: "Create test account", exact: true }).click();
  const created = await creation;
  assert(created.ok(), "Test account can be created through the coach UI");
  const { athlete } = await created.json();
  const isolated = await prisma.client.findUniqueOrThrow({ where: { id: athlete.id },
    select: { userId: true, email: true, phone: true, stripeCustomerId: true, status: true } });
  assert.deepEqual(isolated, { userId: null, email: null, phone: null, stripeCustomerId: null, status: "INACTIVE" });
  assert.equal(await prisma.user.count(), usersBefore, "No email-login User created");

  const fixtureProgramName = "Sample Browser Test Habits";
  const template = await page.request.post(origin + "/api/programs", {
    headers: { origin }, data: { kind: "HABIT", name: fixtureProgramName, durationWeeks: 4 },
  });
  assert.equal(template.status(), 201);
  const { id: habitProgramId } = await template.json();
  await page.getByRole("link", { name: "Assign program to " + testName, exact: true }).click();
  await page.waitForURL("**/client-editor?testAccount=*");
  await page.getByRole("heading", { name: "Assign test program", exact: true }).waitFor();
  await page.getByRole("button", { name: "New client program", exact: true }).click();
  const picker = page.locator('select[name="clientId"]');
  assert.equal(await picker.inputValue(), athlete.id, "The editor defaults to the selected test athlete");
  assert.deepEqual(await picker.locator("option").evaluateAll(options => options.map(option => option.value)), ["", athlete.id],
    "Real clients are not selectable from the test assignment editor");
  await page.locator('select[name="habitProgramId"]').selectOption(habitProgramId);
  const assignment = page.waitForResponse(response => response.url() === origin + "/api/workouts/assign" &&
    response.request().method() === "POST");
  await page.getByRole("button", { name: "Create client program", exact: true }).click();
  const assigned = await assignment;
  assert.equal(assigned.status(), 201, await assigned.text());
  const { id: assignmentId } = await assigned.json();
  const savedAssignment = await prisma.programAssignment.findUniqueOrThrow({
    where: { id: assignmentId }, select: { clientId: true, habitProgramId: true },
  });
  assert.deepEqual(savedAssignment, { clientId: athlete.id, habitProgramId });
  await page.getByRole("link", { name: "Back to test accounts", exact: true }).click();
  await page.waitForURL("**/test-accounts");
  const open = page.getByRole("button", { name: "Open test view for " + testName, exact: true });
  await open.click();
  await page.waitForURL("**/dashboard");
  await page.getByText("Test view (read-only)", { exact: false }).waitFor();
  await page.getByRole("navigation", { name: "Athlete navigation" }).waitFor();
  const session = await page.request.get(origin + "/api/auth/session").then(result => result.json());
  assert.equal(session.user.email, expectedCoachEmail, "Test preview retains the coach identity");
  assert.equal(session.user.id, initialSession.user.id);
  assert.equal(session.user.role, initialSession.user.role);

  await page.getByRole("navigation", { name: "Athlete navigation" }).getByRole("link", { name: "You", exact: true }).click();
  await page.waitForURL("**/profile");
  const previewBar = page.locator(".client-preview-bar");
  await previewBar.waitFor();
  const exit = page.getByRole("button", { name: "Exit test view", exact: true });
  await page.evaluate(() => {
    for (const [name,value] of Object.entries({top:"54px",right:"10px",bottom:"34px",left:"10px"}))
      document.documentElement.style.setProperty("--app-safe-"+name,value);
    window.scrollTo(0, 0);
  });
  const before = await previewBar.boundingBox();
  assert(before && before.y >= 53 && before.y <= 55, "Preview starts below the simulated iPhone status area");
  const exitBox = await exit.boundingBox();
  assert(exitBox && exitBox.y >= 54, "Return to trainer control starts below the status bar");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => scrollY > 100);
  const after = await previewBar.boundingBox();
  assert(after && after.y >= 53 && after.y <= 55, "Preview control remains in the safe area while scrolling");
  await exit.click();
  console.log("PASS safe-area preview: initial and scrolled sticky header, actual return to trainer button");
  await page.waitForURL("**/test-accounts");
  await page.getByRole("heading", { name: "Test accounts", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Exit test view", exact: true }).count(), 0);
  const returned = await page.request.get(origin + "/api/auth/session").then(result => result.json());
  assert.equal(returned.user.id, initialSession.user.id, "Exiting preserves the same coach session");

  const remove = page.getByRole("button", { name: "Remove " + testName, exact: true });
  await remove.click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await open.waitFor();
  await remove.click();
  await page.getByRole("button", { name: "Confirm removal", exact: true }).click();
  await page.getByRole("status").filter({ hasText: testName + " was removed." }).waitFor();
  assert.equal(await open.count(), 0, "Archived test athlete does not appear in the active list");
}
