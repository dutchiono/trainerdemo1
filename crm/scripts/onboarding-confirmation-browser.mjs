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

    // Synthetic fixture only: exercise actual optional-goals UI at a phone
    // width AND the fixed narrow athlete shell in a wide tablet viewport.
    // No real consent or goal records are changed; restore the fixture state.
    const { optionalCoachingDataOptInAt } = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    await prisma.client.update({ where: { id: clientId }, data: { optionalCoachingDataOptInAt: new Date() } });
    try {
      for (const [page, widths, athleteShell] of [
        [athlete, [320, 390, 1024, 1440], true],
        [coach, [390, 1024, 1440], false],
      ]) {
        const previousViewport = page.viewportSize();
        try {
          const loaded = page.waitForResponse(r => r.url() === endpoint + "?clientId=" + clientId && r.status() === 200);
          await page.goto(origin + "/onboarding?step=goals");
          await loaded;
          const row = page.locator(".onboarding-goal-row").first();
          const goal = row.getByLabel("Goal", { exact: true });
          const measure = row.getByLabel("How will we measure it?");
          const date = row.getByLabel("Target date");
          await goal.waitFor();
          await goal.fill("Walk confidently for thirty minutes");
          await measure.fill("Thirty minutes, once a day");
          await date.fill("2027-02-05");
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 });
            // Read actual geometry, not CSS class presence. The athlete
            // column is narrow even when viewport media queries say desktop.
            await page.waitForFunction(() => {
              const row = document.querySelector(".onboarding-goal-row");
              if (!row) return false;
              const r = row.getBoundingClientRect();
              return r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1;
            });
            const geometry = await row.evaluate(node => {
              const bounds = node.getBoundingClientRect();
              const form = node.closest("form").getBoundingClientRect();
              const controls = Array.from(node.querySelectorAll("input, button")).map(el => {
                const r = el.getBoundingClientRect();
                return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
              });
              return { bounds: { x: bounds.x, right: bounds.right, width: bounds.width }, controls, formWidth: form.width,
                scrollOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
            });
            const [g, m, d, remove] = geometry.controls;
            assert.equal(geometry.scrollOverflow, false, "onboarding must not overflow the viewport");
            for (const control of [g, m, d, remove]) {
              assert(control.x >= geometry.bounds.x - 1 && control.right <= geometry.bounds.right + 1,
                "every goal control must stay inside its card: " + JSON.stringify(geometry));
              assert(control.height >= 40, "touch targets stay usable");
            }
            for (const input of [g, m, d]) assert(input.width >= 140, "goal fields must stay usable");
            if (athleteShell || geometry.formWidth < 704) {
              assert(g.bottom < m.y && m.bottom < d.y, "narrow form stacks fields, independent of viewport");
              assert(g.width >= geometry.bounds.width - 40 && m.width >= geometry.bounds.width - 40,
                "narrow form text fields retain their available width");
            } else {
              assert(Math.abs(g.y - m.y) <= 1, "wide coach form uses its space");
            }
            assert.equal(await goal.inputValue(), "Walk confidently for thirty minutes");
            assert.equal(await measure.inputValue(), "Thirty minutes, once a day");
            assert.equal(await date.inputValue(), "2027-02-05");
          }
          const section = page.locator(".onboarding-goal-section").first();
          const rows = section.locator(".onboarding-goal-row");
          const initial = await rows.count();
          await section.getByRole("button", { name: "Add another goal", exact: true }).click();
          assert.equal(await rows.count(), initial + 1);
          await rows.last().getByRole("button", { name: "Remove", exact: true }).click();
          assert.equal(await rows.count(), initial);
          await page.getByRole("button", { name: "Continue", exact: true }).click();
          await page.getByRole("listitem").filter({ hasText: "Walk confidently for thirty minutes" }).waitFor();
          await page.getByRole("button", { name: "Edit goals", exact: true }).first().click();
          assert.equal(await goal.inputValue(), "Walk confidently for thirty minutes");
          assert.equal(await measure.inputValue(), "Thirty minutes, once a day");
          assert.equal(await date.inputValue(), "2027-02-05");
        } finally {
          if (previousViewport) await page.setViewportSize(previousViewport);
        }
      }
      assert.equal(await auditCount(), before + 2, "layout exercise must not submit");
    } finally {
      await prisma.client.update({ where: { id: clientId }, data: { optionalCoachingDataOptInAt } });
    }

  } finally {
    await Promise.all([coach.close(), athlete.close()]);
  }
}
