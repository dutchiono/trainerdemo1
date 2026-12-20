import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

/** Invoked from the disposable-only pilot browser walkthrough. */
export async function verifyFieldTheme({ browser, phone, origin, engine, coachContext, athleteContext }) {
  const mist = "rgb(238, 240, 234)";
  const forest = "rgb(38, 48, 42)";
  const moss = "rgb(165, 196, 94)";
  const fern = "rgb(63, 143, 94)";
  const stone = "rgb(189, 178, 161)";
  const screenshots = process.env.TRAINER_THEME_SCREENSHOTS;
  if (screenshots) await mkdir(screenshots, { recursive: true });
  const save = (page, slug) => screenshots ? page.screenshot({ path: join(screenshots, engine + "-" + slug + ".png"), animations: "disabled" }) : undefined;
  const style = (locator, property) => locator.evaluate((el, key) => getComputedStyle(el).getPropertyValue(key), property);
  const noOverflow = async (page) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "page must fit viewport");
  const channels = (color) => color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number);
  const luminance = (color) => channels(color).map(ch => ch / 255).map(ch => ch <= 0.04045 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4)
    .reduce((sum, ch, i) => sum + ch * [0.2126, 0.7152, 0.0722][i], 0);
  const checkContrast = async (locator, ground) => {
    const ink = await style(locator, "color");
    const L = [luminance(ink), luminance(ground)].sort((a, b) => b - a);
    assert((L[0] + 0.05) / (L[1] + 0.05) >= 4.5, "Small text must be readable: " + ink + " / " + ground);
  };

  for (const [name, options] of [["phone", phone], ["desktop", { viewport: { width: 1440, height: 960 } }]]) {
    const guest = await browser.newContext(options);
    try {
      const page = await guest.newPage();
      await page.goto(origin + "/");
      await page.getByText("New athletes need the invitation code supplied by their coach.", { exact: false }).waitFor();
      const main = page.locator("main");
      const headline = page.getByRole("heading", { level: 1 });
      assert.equal(await style(main, "background-color"), mist);
      assert.equal(await style(headline, "color"), forest);
      assert.match(await style(headline, "font-family"), /^Arial,/i);
      assert.equal(await style(page.getByText("Personal training", { exact: true }), "border-left-color"), fern);
      await noOverflow(page);
      await save(page, "public-" + name);

      await page.getByRole("link", { name: "Sign in", exact: true }).click();
      await page.waitForURL("**/login");
      assert.equal(await style(main, "background-color"), forest);
      const login = page.getByRole("button", { name: "Sign in", exact: true });
      assert.equal(await style(login, "background-color"), moss);
      await checkContrast(login, moss);
      const email = page.getByLabel("Email", { exact: true });
      assert.equal(await style(email, "border-top-color"), stone);
      await email.focus();
      assert.notEqual(await style(email, "outline-style"), "none");
      await noOverflow(page);
      await save(page, "sign-in-" + name);

      await page.goto(origin + "/client/forgot");
      await page.getByRole("heading", { name: "Reset your password" }).waitFor();
      assert.equal(await style(page.locator("main"), "background-color"), mist);
      const send = page.getByRole("button", { name: "Send secure email link" });
      assert.equal(await style(send, "background-color"), forest);
      await checkContrast(send, forest);
      assert.equal(await style(page.getByLabel("Email", { exact: true }), "border-top-color"), "rgb(107, 102, 94)");
      await noOverflow(page);
      for (const route of ["/client/reset", "/client/verify"]) {
        await page.goto(origin + route);
        const invalid = page.getByRole("alert").filter({ hasText: "This link is missing or invalid" });
        await invalid.waitFor();
        assert.equal(await style(invalid, "background-color"), "rgb(248, 236, 234)");
        await checkContrast(invalid, "rgb(248, 236, 234)");
        await noOverflow(page);
      }
    } finally { await guest.close(); }
  }

  const coach = await coachContext.newPage();
  try {
    await coach.setViewportSize({ width: 1440, height: 960 });
    await coach.goto(origin + "/habits");
    const workspace = coach.locator(".trainer-shell");
    const rail = coach.locator("aside:visible").filter({ has: coach.getByRole("link", { name: "Habit templates", exact: true }) });
    assert.equal(await style(workspace, "background-color"), mist);
    assert.equal(await style(rail, "background-color"), forest);
    const active = rail.getByRole("link", { name: "Habit templates", exact: true });
    assert.equal(await active.getAttribute("aria-current"), "page");
    assert.equal(await style(active, "background-color"), moss);
    await checkContrast(active, moss);
    await noOverflow(coach);
    await save(coach, "coach-desktop");
    await coach.setViewportSize(phone.viewport);
    const header = coach.locator(".trainer-shell header").filter({ has: coach.getByText("Menu", { exact: true }) });
    assert.equal(await style(header, "background-color"), forest);
    await noOverflow(coach);
    await save(coach, "coach-phone");
    await coach.goto(origin + "/onboarding?step=review");
    await coach.getByRole("heading", { name: "Client onboarding", exact: true }).waitFor();
    const help = coach.getByRole("button", { name: "Help: restart coach guide" });
    assert.equal(await help.innerText(), "Help");
    assert.equal(await style(help, "position"), "static");
    assert((await help.boundingBox()).height >= 44);
    await help.click();
    await coach.getByRole("dialog", { name: "Build a workout template" }).waitFor();
    await coach.getByRole("button", { name: "Skip guide" }).click();
    await coach.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Help: restart coach guide");
    await noOverflow(coach);
    await save(coach, "coach-onboarding");
  } finally { await coach.close(); }

  const athlete = await athleteContext.newPage();
  try {
    await athlete.setViewportSize(phone.viewport);
    await athlete.goto(origin + "/dashboard");
    const shell = athlete.locator(".client-shell");
    const nav = athlete.getByRole("navigation", { name: "Athlete navigation" });
    await nav.waitFor();
    assert.equal(await style(shell, "background-color"), mist);
    assert.equal(await style(shell, "color"), forest);
    await noOverflow(athlete);
    await save(athlete, "athlete-phone-light");
    await athlete.evaluate(() => localStorage.setItem("trainer-client-theme", "dark"));
    await athlete.reload();
    await athlete.waitForFunction(({ forest, mist }) => {
      const el = document.querySelector('.client-shell[data-client-theme="dark"]');
      if (!el) return false;
      const computed = getComputedStyle(el);
      return computed.backgroundColor === forest && computed.color === mist;
    }, { forest, mist });
    assert.equal(await style(shell, "background-color"), forest);
    assert.equal(await style(shell, "color"), mist);
    await noOverflow(athlete);
    await save(athlete, "athlete-phone-dark");
    await athlete.goto(origin + "/onboarding");
    await athlete.locator('.client-shell[data-client-theme="dark"]').waitFor();
    const field = athlete.getByLabel("Type your name to acknowledge");
    await field.waitFor();
    assert.equal(await style(field, "color"), mist);
    await checkContrast(field, "rgb(32, 40, 35)");
    assert.equal(await style(field, "border-top-color"), stone);
    const athleteHelp = athlete.getByRole("button", { name: "Help: restart athlete guide" });
    assert.equal(await style(athleteHelp, "position"), "static");
    assert.equal(await athleteHelp.innerText(), "Help");
    await noOverflow(athlete);
    await save(athlete, "athlete-onboarding-dark");
    await athlete.evaluate(() => localStorage.removeItem("trainer-client-theme"));
  } finally { await athlete.close(); }
}
