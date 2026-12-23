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
  async function inlineHelp(page, mode) {
    const help = page.getByRole("button", { name: `Help: restart ${mode} guide` });
    assert.equal(await help.count(), 1, page.url());
    assert.equal(await style(help, "position"), "static", page.url());
    assert.equal(await help.innerText(), "Help");
    const box = await help.boundingBox();
    assert(box && box.height >= 44, `Help touch target ${box?.height}px on ${page.url()}`);
    assert.equal(await page.locator(".workspace-guide-fab").count(), 0);
    // First-run guides are modal by design; dismiss one if it is open.
    const skip = page.getByRole("button", { name: "Skip guide" });
    if (await skip.isVisible()) await skip.click();
    // Scroll a normal-flow control into the usable area above fixed navigation.
    await help.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    await help.click();
    await page.getByRole("dialog").waitFor();
    await skip.click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Help: restart "));
    assert(await help.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), "Help must be reachable without covering page content: " + page.url());
    return help;
  }
  // A route must load the actual hashed stylesheet for this build, not
  // just happen to paint a similar background with fallback HTML.
  const sharedAssets = new Set();
  async function sharedField(page, ground = mist, ink = forest) {
    const current = await page.evaluate(() => {
      const css = getComputedStyle(document.body);
      return {
        ground: css.backgroundColor,
        ink: css.color,
        font: css.fontFamily,
        assets: Array.from(document.styleSheets, sheet => sheet.href)
          .filter(Boolean)
          .map(href => new URL(href))
          .filter(url => url.origin === location.origin && /^\/_next\/static\/.+\.css$/.test(url.pathname))
          .map(url => url.pathname),
      };
    });
    assert.equal(current.ground, ground, page.url());
    assert.equal(current.ink, ink, page.url());
    assert.match(current.font, /^Arial,/i, page.url());
    assert(current.assets.length, "Missing deployed CSS for " + page.url());
    if (sharedAssets.size === 0) current.assets.forEach(css => sharedAssets.add(css));
    else {
      for (const css of sharedAssets) if (!current.assets.includes(css)) sharedAssets.delete(css);
      assert(sharedAssets.size, "No common deployed stylesheet on " + page.url());
    }
  }
  const channels = (color) => color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number);
  const luminance = (color) => channels(color).map(ch => ch / 255).map(ch => ch <= 0.04045 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4)
    .reduce((sum, ch, i) => sum + ch * [0.2126, 0.7152, 0.0722][i], 0);
  const checkContrast = async (locator, ground) => {
    const ink = await style(locator, "color");
    const L = [luminance(ink), luminance(ground)].sort((a, b) => b - a);
    assert((L[0] + 0.05) / (L[1] + 0.05) >= 4.5, "Small text must be readable: " + ink + " / " + ground);
  };

  for (const [name, options] of [["phone", phone], ["tablet", { viewport: { width: 768, height: 1024 }, hasTouch: true }], ["desktop", { viewport: { width: 1440, height: 960 } }]]) {
    const guest = await browser.newContext(options);
    try {
      const page = await guest.newPage();
      await page.goto(origin + "/");
      await page.getByText("New athletes need the invitation code supplied by their coach.", { exact: false }).waitFor();
      await sharedField(page);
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
      await sharedField(page);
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
      await sharedField(page);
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
        await sharedField(page);
        await noOverflow(page);
      }
      const guestRoutes = [
        ["/client", forest],
        ["/client/register", mist],
        ["/client/verify-signup", mist, "Public signup is not enabled."],
        ["/legal/privacy", mist, "Privacy Notice"],
        ["/legal/terms", mist, "Terms of Service"],
        ["/open", forest, "Open your workspace"],
        ["/project-costs", forest, "Trainer CRM"],
        ["/trainer-theme-qa-missing", mist, "We couldn’t find that page", 404],
      ];
      for (const [route, background, title, status = 200] of guestRoutes) {
        const response = await page.goto(origin + route);
        assert.equal(response?.status(), status, route);
        const heading = page.locator("main").getByRole("heading", { level: 1 });
        if (title) assert.equal(await heading.innerText(), title, route);
        else await heading.waitFor();
        await sharedField(page);
        assert.equal(await style(page.locator("main"), "background-color"), background, route);
        await noOverflow(page);
        if (route === "/project-costs") {
          const rates = page.getByRole("region", { name: "Work and rates" });
          assert.equal(await style(rates, "overflow-x"), "auto");
          if (name === "phone") assert(await rates.evaluate(el => el.scrollWidth > el.clientWidth), "phone can scroll the wide table without clipping the entire page");
        }
        if (route === "/trainer-theme-qa-missing") {
          const recover = page.getByRole("link", { name: "Sign in", exact: true });
          assert.equal(await recover.getAttribute("referrerpolicy"), "no-referrer");
          await recover.click();
          await page.waitForURL("**/login");
          assert.equal(await page.evaluate(() => document.referrer), "", "status navigation never forwards the failed URL");
        }
      }
      for (const route of ["/client/login", "/admin", "/onboarding", "/test-accounts"]) {
        await page.goto(origin + route);
        await page.waitForURL("**/login");
        await sharedField(page);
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
    await sharedField(coach);
    await save(coach, "coach-onboarding");
    await coach.setViewportSize({ width: 768, height: 1024 });
    for (const route of ["/dashboard", "/clients", "/workouts", "/nutrition", "/habits", "/onboarding"]) {
      const response = await coach.goto(origin + route);
      assert.equal(response?.status(), 200, route);
      assert.equal(new URL(coach.url()).pathname, route);
      await inlineHelp(coach, "coach");
      await sharedField(coach);
      assert.equal(await style(workspace, "background-color"), mist);
    }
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
    for (const viewport of [{ width: 320, height: 640 }, phone.viewport, { width: 768, height: 1024 }]) {
      await athlete.setViewportSize(viewport);
      await athlete.goto(origin + "/dashboard");
      const help = await inlineHelp(athlete, "athlete");
      const agenda = athlete.getByRole("link", { name: "View agenda" });
      const agendaBox = await agenda.boundingBox();
      const helpBox = await help.boundingBox();
      assert(helpBox.y >= agendaBox.y + agendaBox.height, "Help must follow the appointment link in document flow.");
      await agenda.click();
      await athlete.waitForURL("**/coaching?section=training#appointments");
      await inlineHelp(athlete, "athlete");
      await athlete.goto(origin + "/check-ins");
      await inlineHelp(athlete, "athlete");
      await noOverflow(athlete);
    }
    await athlete.setViewportSize(phone.viewport);
    await athlete.goto(origin + "/profile");
    await athlete.locator(".client-shell").waitFor();
    await athlete.evaluate(() => {
      for (const [name,value] of Object.entries({top:"54px",right:"10px",bottom:"34px",left:"10px"}))
        document.documentElement.style.setProperty("--app-safe-"+name,value);
      window.scrollTo(0,0);
    });
    const mainBox = await athlete.locator(".client-shell main").boundingBox();
    const navBox = await nav.boundingBox();
    assert(mainBox && mainBox.y >= 54 && mainBox.x >= 10, "Athlete content starts in the safe area");
    assert(navBox && navBox.y + navBox.height <= phone.viewport.height - 33, "Athlete bottom navigation clears the home indicator");
    assert.equal(await athlete.evaluate(() => getComputedStyle(document.body, "::before").height), "54px");
    await noOverflow(athlete);
    await save(athlete, "athlete-phone-safe-area");
    console.log("PASS safe-area athlete: top status bar, horizontal edges and bottom home indicator");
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
    await sharedField(athlete);
    await save(athlete, "athlete-onboarding-dark");
    for (const route of ["/dashboard", "/workouts", "/coaching", "/profile"]) {
      const response = await athlete.goto(origin + route);
      assert.equal(response?.status(), 200, route);
      assert.equal(new URL(athlete.url()).pathname, route);
      await athlete.waitForFunction(({ forest, mist }) => {
        const el = document.querySelector('.client-shell[data-client-theme="dark"]');
        if (!el) return false;
        const computed = getComputedStyle(el);
        return computed.backgroundColor === forest && computed.color === mist;
      }, { forest, mist });
      await inlineHelp(athlete, "athlete");
      await sharedField(athlete);
      assert.equal(await style(shell, "background-color"), forest);
    }
    await athlete.evaluate(() => localStorage.removeItem("trainer-client-theme"));
  } finally { await athlete.close(); }
}
