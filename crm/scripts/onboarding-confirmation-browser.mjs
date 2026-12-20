import assert from "node:assert/strict";

export async function verifyOnboardingConfirmation({ origin, coachContext, athleteContext, clientId, otherClientId, prisma }) {
  const endpoint = origin + "/api/onboarding";
  const auditCount = () => prisma.auditEvent.count({
    where: { action: "onboarding.submitted", entityId: clientId },
  });
  // The seeded "QA Athlete" is the first active client by last name.
  // A saved recap legitimately hides the coach selector after the GET completes.
  const begin = async page => {
    const loaded = page.waitForResponse(r => r.url() === endpoint + "?clientId=" + clientId && r.status() === 200);
    await page.goto(origin + "/onboarding");
    await loaded;
  };
  const review = async (page, name) => {
    const nameInput = page.getByLabel("Type your name to acknowledge");
    await nameInput.fill(name);
    const boxes = await page.getByRole("checkbox").all();
    assert.equal(boxes.length, 5);
    for (const box of boxes) await box.check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("heading", { name: "Acknowledged by " + name }).waitFor();
  };
  const submit = page => page.locator("form footer button[type=submit]");
  const confirm = async (page, next, href) => {
    const saved = page.getByRole("heading", { name: "Onboarding saved", exact: true });
    await saved.waitFor();
    assert.equal(await submit(page).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Back", exact: true }).count(), 0);
    assert.equal(await page.getByRole("link", { name: next, exact: true }).getAttribute("href"), href);
    await page.waitForFunction(() => document.activeElement?.id === "onboarding-saved");
  };
  const post = page => page.waitForResponse(r => r.url() === endpoint && r.request().method() === "POST");
  const coach = await coachContext.newPage();
  const athlete = await athleteContext.newPage();
  try {
    const before = await auditCount();
    await begin(coach);
    await review(coach, "Sample Coach");
    assert.equal(await auditCount(), before, "Continue must never save onboarding");
    assert.equal(await submit(coach).isEnabled(), true, "Review must wait for an explicit submit");

    const failOnce = async route => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fulfill({ status: 503, json: { error: "Temporary fixture failure. Try again." } });
    };
    await coach.route(endpoint, failOnce);
    assert.equal(await submit(coach).count(), 1, (await coach.locator("form").allTextContents()).join("\n"));
    assert.equal((await submit(coach).innerText()).trim(), "Submit onboarding");
    await submit(coach).click();
    await coach.getByRole("alert").filter({ hasText: "Temporary fixture failure" }).waitFor();
    assert.equal(await auditCount(), before);
    assert.equal(await submit(coach).isEnabled(), true);
    await coach.getByRole("heading", { name: "Acknowledged by Sample Coach" }).waitFor();
    await coach.unroute(endpoint, failOnce);

    let entered;
    const started = new Promise(resolve => { entered = resolve; });
    let release;
    const held = new Promise(resolve => { release = resolve; });
    let posts = 0;
    const hold = async route => {
      if (route.request().method() !== "POST") return route.continue();
      posts++;
      entered();
      await held;
      await route.continue();
    };
    await coach.route(endpoint, hold);
    try {
      const saved = post(coach);
      await submit(coach).click();
      await started;
      const pending = coach.getByRole("button", { name: "Saving…", exact: true });
      assert.equal(await pending.isEnabled(), false);
      assert.equal(await coach.getByLabel("Athlete", { exact: true }).isEnabled(), false);
      await pending.evaluate(button => button.form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
      release();
      assert.equal((await saved).status(), 201);
      await confirm(coach, "View client", "/clients/" + clientId);
    } finally {
      release();
      await coach.unroute(endpoint, hold);
    }
    assert.equal(posts, 1);
    assert.equal(await auditCount(), before + 1);
    await coach.getByRole("button", { name: "Edit onboarding", exact: true }).click();
    assert.equal(await coach.getByLabel("Type your name to acknowledge").inputValue(), "Sample Coach");
    assert.equal(await submit(coach).count(), 0);
    assert.equal(await auditCount(), before + 1);

    await begin(coach);
    await confirm(coach, "View client", "/clients/" + clientId);
    const picker = coach.getByLabel("Athlete", { exact: true });
    assert.equal(await picker.inputValue(), clientId);
    const otherLoaded = coach.waitForResponse(r => r.url() === endpoint + "?clientId=" + otherClientId && r.status() === 200);
    await picker.selectOption(otherClientId);
    await otherLoaded;
    assert.equal(await coach.getByLabel("Type your name to acknowledge").inputValue(), "");
    assert.equal(await submit(coach).count(), 0);
    const firstLoaded = coach.waitForResponse(r => r.url() === endpoint + "?clientId=" + clientId && r.status() === 200);
    await picker.selectOption(clientId);
    await firstLoaded;
    await confirm(coach, "View client", "/clients/" + clientId);
    assert.equal(await auditCount(), before + 1);
    await begin(athlete);
    await confirm(athlete, "Go to dashboard", "/dashboard");
    await athlete.getByRole("button", { name: "Edit onboarding", exact: true }).click();
    assert.equal(await athlete.getByLabel("Type your name to acknowledge").inputValue(), "Sample Coach");
    await review(athlete, "Sample Athlete");
    const saved = post(athlete);
    await submit(athlete).click();
    assert.equal((await saved).status(), 201);
    await confirm(athlete, "Go to dashboard", "/dashboard");
    await athlete.reload();
    await confirm(athlete, "Go to dashboard", "/dashboard");
    assert.equal(await auditCount(), before + 2);
    const row = await prisma.onboardingAgreement.findUniqueOrThrow({ where: { clientId } });
    assert.equal(row.acknowledgedName, "Sample Athlete");
  } finally {
    await Promise.all([coach.close(), athlete.close()]);
  }
}
