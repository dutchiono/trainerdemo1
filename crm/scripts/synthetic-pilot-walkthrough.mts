import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const origin = "http://127.0.0.1:3121";
const dsn = "postgresql://qa:qa@127.0.0.1:55461/trainer_walk";
assert.equal(process.env.DATABASE_URL, dsn, "Only the reserved disposable database is allowed");
assert.equal(process.env.NEXTAUTH_URL, origin);
assert.equal(process.env.TRAINER_SIGNUP_MODE, "invite-only");
for (const key of ["STRIPE_SECRET_KEY", "RESEND_API_KEY", "SMTP_HOST", "GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SERVICE_ACCOUNT_JSON_BASE64"]) {
  assert(!process.env[key], "External integration must stay disabled: " + key);
}
const require = createRequire(import.meta.url);
const pw = require(process.env.TRAINER_TEST_PLAYWRIGHT_PATH || "playwright");
const localChromium = process.env.TRAINER_TEST_CHROMIUM;
const prisma = new PrismaClient({ adapter: new PrismaPg(dsn) });
const engine = process.env.TRAINER_TEST_BROWSER || "chromium";
assert(["chromium", "webkit"].includes(engine));
const isWebKit = engine === "webkit";
const phone = pw.devices[isWebKit ? "iPhone 13" : "Pixel 7"];
const browser = isWebKit ? await pw.webkit.launch()
  : await pw.chromium.launch(localChromium ? { executablePath: localChromium, args: ["--no-sandbox", "--disable-dev-shm-usage"] } : undefined);
const password = "synthetic-fixture-use-only";
const timezone = "America/New_York";
const terms = "2026-12-12";
type Response = { status(): number; text(): Promise<string>; json(): Promise<Record<string, unknown>> };
type BrowserResponse = Response & { url(): string; request(): { method(): string; postDataJSON(): { action?: string; mutation?: { action?: string } } } };
function templateReviewCommitted(response: BrowserResponse, mutationAction: string) {
  if (response.url() !== origin + "/api/template-change-review" || response.request().method() !== "POST") return false;
  const body = response.request().postDataJSON();
  return body.action === "commit" && body.mutation?.action === mutationAction;
}
async function checked(response: Response, status: number) {
  assert.equal(response.status(), status, await response.text());
  return response.json();
}
function wall(d: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).replace(" ", "T");
}
function appointmentLabel(d: Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);
}
function pass(text: string) { console.log("PASS " + text); }
try {
  assert.equal(await prisma.organization.count(), 0, "Start with an empty disposable database");
  const org = await prisma.organization.create({ data: { slug: "trainer-jon", name: "Synthetic Trainer", timezone } });
  const outsiderOrg = await prisma.organization.create({ data: { slug: "synthetic-other", name: "Other Workspace" } });
  const passwordHash = await hash(password, 8);
  const createUser = (email: string, role: "OWNER" | "ADMIN" | "TRAINER" | "ASSISTANT" | "CLIENT", organizationId = org.id) => prisma.user.create({ data: { email, role, organizationId, name: email.split("@")[0], passwordHash } });
  const owner = await createUser("coach@example.test", "OWNER");
  const trainer = await createUser("trainer@example.test", "TRAINER");
  const outsider = await createUser("outsider@example.test", "OWNER", outsiderOrg.id);
  const otherAthlete = await createUser("other@example.test", "CLIENT");
  const uninvited = await prisma.client.create({ data: { organizationId: org.id, userId: otherAthlete.id, status: "LEAD", firstName: "Other", lastName: "Fixture" } });
  const athleteEmail = "athlete@example.test";
  const issueFixtureInvite = (email: string) =>
    execFileSync(process.execPath, ["--import", "tsx", "scripts/issue-athlete-pilot-invite.ts"],
      { input: email + "\n", encoding: "utf8" }).trim();
  const firstInviteLink = issueFixtureInvite(athleteEmail);
  const inviteLink = issueFixtureInvite(athleteEmail);
  const parsedInvite = new URL(inviteLink);
  assert.equal(parsedInvite.origin, origin);
  assert.equal(parsedInvite.pathname, "/client/register");
  assert.equal(parsedInvite.search, "");
  const firstInvite = new URLSearchParams(new URL(firstInviteLink).hash.slice(1)).get("invite");
  const invite = new URLSearchParams(parsedInvite.hash.slice(1)).get("invite");
  assert(firstInvite && invite);
  assert.notEqual(firstInvite, invite);
  const output = { firstName: "QA", lastName: "Athlete", email: athleteEmail, password, acceptedTermsVersion: terms };
  const ac = await browser.newContext({ ...phone, timezoneId: "Asia/Tokyo" });
  const cp = await browser.newContext({ ...phone, timezoneId: "America/Los_Angeles" });
  const tc = await browser.newContext(), oc = await browser.newContext(), bc = await browser.newContext();
  async function login(context: typeof cp, email: string, portal = "trainer", suppliedPassword = password) {
    const csrf = await checked(await context.request.get(origin + "/api/auth/csrf"), 200);
    await context.request.post(origin + "/api/auth/callback/credentials", { form: { csrfToken: String(csrf.csrfToken), email, password: suppliedPassword, portal, callbackUrl: origin + "/dashboard", json: "true" } });
    const session = await context.request.get(origin + "/api/auth/session").then((r: Response) => r.json());
    assert.equal((session.user as { email: string })?.email, email);
  }
  await Promise.all([login(cp, owner.email), login(tc, trainer.email), login(oc, outsider.email), login(bc, otherAthlete.email, "client")]);
  const insightsAdmin = await createUser("insights-admin@example.test", "ADMIN");
  const insightsAssistant = await createUser("insights-assistant@example.test", "ASSISTANT");
  const iv = await browser.newContext(phone), ia = await browser.newContext(phone);
  try {
    await Promise.all([login(iv, insightsAdmin.email), login(ia, insightsAssistant.email)]);
    const { verifyCoachAssignmentBrowser } = await import("./coach-assignment-browser.mjs");
    await verifyCoachAssignmentBrowser({ origin, prisma, org, outsiderOrg, owner, trainer, admin: insightsAdmin, assistant: insightsAssistant, athlete: otherAthlete, outsider, ownerBrowser: cp, adminBrowser: iv, trainerBrowser: tc, assistantBrowser: ia, outsideBrowser: oc, athleteBrowser: bc, browser, phone });
    pass("Coach assignment: owner/admin assign, reassign and unassign; roster, reload, audit, conflict and tenant guards; program records unchanged");
    const lifecycleAthlete = await createUser("lifecycle-athlete@example.test","CLIENT");
    const lifecycleContext = await browser.newContext(phone);
    try {
      const {verifyClientLifecycle} = await import("./client-program-lifecycle-browser.mjs");
      await verifyClientLifecycle({origin,prisma,org,admin:insightsAdmin,adminContext:iv,athlete:lifecycleAthlete,athleteContext:lifecycleContext,timezone,loginAthlete:()=>login(lifecycleContext,lifecycleAthlete.email,"client")});
      pass("Existing client lifecycle: direct roster and client-program entry, coach assignment, independent templates, future rollover and correct log lineage");
    } finally { await lifecycleContext.close(); await prisma.user.delete({where:{id:lifecycleAthlete.id}}); }
    const moveAthlete = await createUser("move-athlete@example.test","CLIENT");
    const moveContext = await browser.newContext(phone), movePreview = await browser.newContext(phone);
    try {
      const {verifyCoachingDayMoves}=await import("./coaching-day-move-browser.mjs");
      await verifyCoachingDayMoves({origin,prisma,org,admin:insightsAdmin,adminContext:iv,athlete:moveAthlete,athleteContext:moveContext,unauthorizedContexts:[iv,tc,ia,oc],otherAthleteContext:bc,previewContext:movePreview,timezone,loginAthlete:()=>login(moveContext,moveAthlete.email,"client"),loginPreview:()=>login(movePreview,insightsAdmin.email),trainer,trainerContext:tc,assistantContext:ia,outsideContext:oc});
    } finally { await Promise.all([moveContext.close(),movePreview.close()]); await prisma.user.delete({where:{id:moveAthlete.id}}); }
    const { verifyInsightsSql } = await import("./insights-sql-browser.mjs");
    await verifyInsightsSql({ origin, prisma, org, outsiderOrg, owner, outsideOwner: outsider, trainer, admin: insightsAdmin, coach: cp, adminBrowser: iv, assistantBrowser: ia, trainerBrowser: tc, outsideBrowser: oc, athleteBrowser: bc, browser });
    const { verifyReminderInsightsBrowser } = await import("./reminder-insights-browser.mjs");
    await verifyReminderInsightsBrowser({ origin, prisma, organizationId: org.id, outsideOrganizationId: outsiderOrg.id, adminBrowser: iv, outsideBrowser: oc, trainerBrowser: tc, athleteBrowser: bc });
    const { verifyCoachPushSelfTestBrowser } = await import("./coach-push-self-test-browser.mjs");
    await verifyCoachPushSelfTestBrowser({ origin, prisma, browser, phone, ownerBrowser: cp, unauthorizedBrowsers: [iv, ia, oc, tc, bc] });
    pass("coach self-test UI works with disposable push, rejects other roles, and avoids athlete analytics");
    const firstHabitAthlete = await createUser("first-habit-athlete@example.test", "CLIENT");
    try {
      const { verifyHabitAssignmentOnboarding } = await import("./habit-assignment-onboarding-browser.mjs");
      await verifyHabitAssignmentOnboarding({ origin, browser, phone, adminContext: iv, otherContext: bc, prisma, organizationId: org.id, adminId: insightsAdmin.id, athlete: firstHabitAthlete, password });
    } finally {
      await prisma.user.delete({ where: { id: firstHabitAthlete.id } });
    }
    pass("Insights SQL: real admin UI, full workspace, assigned trainer scope, unrelated tenant isolation, client denial and bounded reports");
  } finally {
    await Promise.all([iv.close(), ia.close()]);
    await prisma.user.deleteMany({ where: { id: { in: [insightsAdmin.id, insightsAssistant.id] } } });
  }
  const occurrenceAthlete=await createUser("occurrence-athlete@example.test","CLIENT");
  const occurrenceContext=await browser.newContext(phone);
  try {
    const {verifyWorkoutOccurrences}=await import("./workout-occurrence-browser.mjs");
    await verifyWorkoutOccurrences({origin,prisma,org,owner,athlete:occurrenceAthlete,context:occurrenceContext,adminBrowser:cp,loginAthlete:()=>login(occurrenceContext,occurrenceAthlete.email,"client")});
  } finally { await occurrenceContext.close(); await prisma.user.delete({where:{id:occurrenceAthlete.id}}); }
  const { verifySyntheticTestAthlete } = await import("./synthetic-test-athlete-api.mjs");
  await verifySyntheticTestAthlete({origin, prisma, coach: cp, trainer: tc, outsider: oc, athlete: bc, ordinaryClientId: uninvited.id});
  pass("restricted coach test athletes: positive provenance, signed read-only preview, no login or payment, soft archive");

  const testAccountsPage = await cp.newPage();
  try {
    const { verifyTestAccountsBrowser } = await import("./test-accounts-browser.mjs");
    await verifyTestAccountsBrowser({ page: testAccountsPage, prisma, origin, expectedCoachEmail: owner.email });
    pass("authorized phone menu creates, previews, exits and archives a synthetic test athlete without replacing the coach session");
  } finally { await testAccountsPage.close(); }

  const { verifyFieldTheme } = await import("./trainer-field-theme-smoke.mjs");
  await verifyFieldTheme({ browser, phone, origin, engine, coachContext: tc, athleteContext: bc });
  pass("Field palette renders on public, coach and athlete screens at phone and desktop widths");

  const directory = await tc.newPage();
  try {
    await directory.goto(origin + "/access-directory");
    assert.equal(
      await directory.getByRole("link", { name: "Access directory", exact: true }).getAttribute("href"),
      "/access-directory",
    );
    await directory.getByRole("heading", { name: "Access directory", exact: true }).waitFor();
    assert.equal(await directory.getByRole("link", { name: "Live", exact: true }).count(), 22);
    assert.equal(await directory.getByRole("link", { name: "Staging", exact: true }).count(), 22);
    assert.equal(
      await directory.getByRole("link", { name: "Live", exact: true }).first().getAttribute("href"),
      "https://delocotraining.miono.live/dashboard",
    );
    assert.equal(
      await directory.getByRole("link", { name: "Staging", exact: true }).first().getAttribute("href"),
      "https://delocotraining-staging.miono.live/dashboard",
    );
  } finally { await directory.close(); }
  const clientDirectory: Response & { headers(): Record<string, string> } =
    await bc.request.get(origin + "/access-directory", { maxRedirects: 0 });
  assert.equal(clientDirectory.status(), 307);
  assert.equal(new URL(clientDirectory.headers().location, origin).pathname, "/dashboard");
  pass("staff access directory exposes all live/staging routes while athlete access is denied");

  // Both roles sign in through the same real UI. Keep the onboarding setup context untouched.
  for (const [account, role, oldBookmark] of [[owner, "OWNER", false], [otherAthlete, "CLIENT", true]] as const) {
    const context = await browser.newContext(phone);
    try {
      const page = await context.newPage();
      if (oldBookmark) {
        await page.goto(origin + "/client/login");
      } else {
        await page.goto(origin + "/");
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
      }
      await page.waitForURL(origin + "/login");
      const emailInput = page.getByLabel("Email", { exact: true });
      const passwordInput = page.getByLabel("Password", { exact: true });
      assert.equal(await emailInput.inputValue(), "");
      assert.equal(await passwordInput.inputValue(), "");
      await emailInput.fill(account.email);
      await passwordInput.fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/dashboard");
      const session = await checked(await context.request.get(origin + "/api/auth/session"), 200);
      const user = session.user as { email: string; role: string };
      assert.equal(user.email, account.email);
      assert.equal(user.role, role);
      if (role === "CLIENT") {
        assert.equal(await page.getByRole("link", { name: "Schedule", exact: true }).count(), 0);
      }
    } finally { await context.close(); }
  }
  for (const [email, portal, suppliedPassword] of [[owner.email, "client", password], [otherAthlete.email, "trainer", password], [owner.email, "unified", "wrong-fixture-password"]] as const) {
    const context = await browser.newContext();
    try {
      const csrf = await checked(await context.request.get(origin + "/api/auth/csrf"), 200);
      await context.request.post(origin + "/api/auth/callback/credentials", { form: {
        csrfToken: String(csrf.csrfToken), email, password: suppliedPassword, portal,
        callbackUrl: origin + "/dashboard", json: "true",
      } });
      assert.equal((await checked(await context.request.get(origin + "/api/auth/session"), 200)).user, undefined);
    } finally { await context.close(); }
  }
  pass("One login handles both roles; old athlete bookmark, legacy scopes and invalid credentials remain safe");

  // Exercise the exact installed-start route and browser install ingredients.
  // Native Chrome/Safari install UI & standalone OS storage remain manual.
  const installManifest = await fetch(origin + "/manifest.webmanifest");
  assert.equal(installManifest.status, 200);
  const manifest = await installManifest.json() as {
    id: string; name: string; short_name: string; start_url: string; display: string; icons: { src: string }[];
  };
  assert.equal(manifest.id, "/client");
  assert.equal(manifest.name, "DeLoCo Training");
  assert.equal(manifest.short_name, "DeLoCo");
  assert.equal(manifest.start_url, "/open");
  assert.equal(manifest.display, "standalone");
  const publicHome = await fetch(origin + "/");
  assert.equal(publicHome.status, 200);
  const publicHomeHtml = await publicHome.text();
  assert.match(publicHomeHtml, /DeLoCo Training/);
  assert.doesNotMatch(publicHomeHtml, /Workspace &amp; testing directory|delocotraining-staging/);
  for (const [assetPath, size] of [["/app-192.png", 192], ["/app-512.png", 512],
    ["/app-maskable-512.png", 512], ["/apple-touch-icon.png", 180]] as const) {
    assert(assetPath === "/apple-touch-icon.png" || manifest.icons.some((entry) => entry.src === assetPath));
    const icon = await fetch(origin + assetPath);
    assert.equal(icon.status, 200);
    const png = Buffer.from(await icon.arrayBuffer());
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  const installedGuest = await ac.newPage();
  try {
    await installedGuest.goto(origin + manifest.start_url);
    await installedGuest.getByRole("heading", { name: "Open your workspace" }).waitFor();
    assert.equal(await installedGuest.getByRole("link", { name: "Athlete access" }).getAttribute("href"), "/client");
    assert.equal(await installedGuest.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/login");
  } finally { await installedGuest.close(); }
  for (const context of [cp, bc]) {
    const launch: Response & { headers(): Record<string, string> } =
      await context.request.get(origin + manifest.start_url, { maxRedirects: 0 });
    assert.equal(launch.status(), 307);
    assert.equal(new URL(launch.headers().location, origin).pathname, "/dashboard");
  }
  pass("Android manifest icons and Apple touch icon match; signed-out installed entry exposes correct role links and both signed-in roles route to dashboard");

  const athlete = await ac.newPage();
  assert.equal((await ac.request.post(origin + "/api/client-access/register", { data: output })).status(), 403);

  const register = origin + "/api/client-access/register";
  const signupKey = { email_purpose: { email: athleteEmail, purpose: "SIGNUP" as const } };
  const currentInvite = await prisma.clientAccessToken.findUniqueOrThrow({ where: signupKey });
  // Exercise invitation lifecycle without any mail or non-fixture account.
  assert.equal(await prisma.clientAccessToken.count({ where: { email: athleteEmail, purpose: "SIGNUP" } }), 1);
  assert.equal((await ac.request.post(register, { data: { ...output, inviteCode: firstInvite } })).status(), 403);
  assert.equal((await ac.request.post(register, { data: { ...output, email: "wrong-invite@example.test", inviteCode: invite } })).status(), 403);
  assert.equal((await ac.request.post(register, { data: { ...output, email: otherAthlete.email, inviteCode: invite } })).status(), 403);
  assert.equal(await prisma.user.count({ where: { email: "wrong-invite@example.test" } }), 0);
  await prisma.clientAccessToken.update({ where: signupKey, data: { expiresAt: new Date(Date.now() - 60_000) } });
  assert.equal((await ac.request.post(register, { data: { ...output, inviteCode: invite } })).status(), 403);
  await prisma.clientAccessToken.update({ where: signupKey, data: { expiresAt: currentInvite.expiresAt } });
  assert.equal((await ac.request.post(register, { data: { ...output, acceptedTermsVersion: undefined, inviteCode: invite } })).status(), 400);

  assert.equal((await prisma.clientAccessToken.findUniqueOrThrow({ where: signupKey })).id, currentInvite.id);
  assert.equal(await prisma.user.count({ where: { email: athleteEmail } }), 0);
  assert.equal(await prisma.client.count({ where: { email: athleteEmail } }), 0);
  const legacyEmail = "legacy-fixture@example.test";
  const legacyCode = "L".repeat(43);
  const legacy = await prisma.clientAccessToken.create({ data: { email: legacyEmail, purpose: "SIGNUP",
    tokenHash: createHash("sha256").update(legacyCode).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
  assert.equal((await ac.request.post(origin + "/api/client-access/complete", { data: {
    token: legacyCode, purpose: "SIGNUP", password, firstName: output.firstName, lastName: output.lastName,
    acceptedTermsVersion: terms } })).status(), 403);
  assert.equal(await prisma.user.count({ where: { email: legacyEmail } }), 0);
  assert.equal(await prisma.client.count({ where: { email: legacyEmail } }), 0);
  assert.equal(await prisma.clientAccessToken.count({ where: { id: legacy.id } }), 1);
  await prisma.clientAccessToken.delete({ where: { id: legacy.id } });
  pass("invite replacement and expiry, acceptance-before-consumption, and disabled legacy verification");

  await athlete.goto(origin + "/client/register");
  await athlete.getByText("Open the signup link from your coach.", { exact: false }).waitFor();
  assert.equal(await athlete.getByLabel("Invitation code").isVisible(), false, "Legacy code field is behind a disclosure");
  await athlete.goto(inviteLink);
  await athlete.getByText("Invitation link loaded.", { exact: false }).waitFor();
  assert.equal(new URL(athlete.url()).hash, "", "Invitation fragment must be scrubbed");
  assert.equal(await athlete.getByLabel("Invitation code").count(), 0, "Invitation links never require typing a code");
  await athlete.getByLabel("Email", { exact: true }).fill(athleteEmail);
  await athlete.getByLabel("First name").fill(output.firstName);
  await athlete.getByLabel("Last name").fill(output.lastName);
  await athlete.locator('input[name="password"]').fill(password);
  await athlete.getByRole("checkbox").check();
  await athlete.getByRole("button", { name: "Create account", exact: true }).click();
  await athlete.waitForURL("**/onboarding");
  const user = await prisma.user.findUniqueOrThrow({ where: { email: athleteEmail } });
  const lead = await prisma.client.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(lead.status, "LEAD");
  assert.equal(lead.optionalCoachingDataOptInAt, null);
  assert.equal(await prisma.auditEvent.count({ where: { organizationId: org.id, actorId: user.id, action: "athlete.terms.accepted" } }), 1);
  assert.equal((await ac.request.post(origin + "/api/client-access/register", { data: { ...output, inviteCode: invite } })).status(), 403);
  pass("invite required and consumed; athlete signs in directly to onboarding; terms recorded and default privacy off");
  const activationUrl = origin + "/api/clients/" + lead.id + "/activate-pilot";
  for (const [context, expected] of [[ac, 403], [tc, 403], [oc, 404]] as const) {
    assert.equal((await context.request.post(activationUrl, { data: {} })).status(), expected);
  }
  assert.equal((await cp.request.post(activationUrl, { data: {}, headers: { origin: "https://example.test", "sec-fetch-site": "cross-site" } })).status(), 403);
  assert.equal((await cp.request.post(origin + "/api/clients/" + uninvited.id + "/activate-pilot", { data: {} })).status(), 404);
  const coach = await cp.newPage();
  await coach.goto(origin + "/clients?status=LEAD");
  await coach.getByRole("link", { name: "QA Athlete", exact: true }).click();
  const activation = coach.waitForResponse((res: BrowserResponse) => res.url() === activationUrl && res.request().method() === "POST");
  await coach.getByRole("button", { name: "Activate pilot athlete", exact: true }).click();
  await checked(await activation, 200);
  const activated = await prisma.client.findUniqueOrThrow({ where: { id: lead.id }, include: { invoices: true, subscriptions: true } });
  assert.equal(activated.status, "ACTIVE");
  assert.equal(activated.optionalCoachingDataOptInAt, null);
  assert.equal(activated.invoices.length + activated.subscriptions.length, 0);
  assert.equal(await prisma.auditEvent.count({ where: { organizationId: org.id, actorId: owner.id, action: "athlete.pilot_lead.activated", entityId: lead.id } }), 1);
  assert.equal((await cp.request.post(activationUrl, { data: {} })).status(), 404);
  pass("owner activates through actual Clients UI with no fixture status promotion; unsafe actor/tenant/origin/lead/replay denied, no billing or consent writes");
  const { verifyOnboardingConfirmation } = await import("./onboarding-confirmation-browser.mjs");
  await prisma.onboardingTemplate.upsert({
    where: { organizationId: org.id },
    update: { content: { billing: { enabled: false } } },
    create: { organizationId: org.id, content: { billing: { enabled: false } } },
  });
  await verifyOnboardingConfirmation({ origin, coachContext: cp, athleteContext: ac, clientId: lead.id, otherClientId: uninvited.id, prisma });
  pass("coach and athlete onboarding: failed save retains draft; pending submission is single; completion and deliberate edit are distinct");

  await prisma.onboardingTemplate.upsert({
    where: { organizationId: org.id },
    update: {
      content: {
        billing: {
          enabled: true,
          mode: "assigned_only",
          allowYearlyToggle: false,
          defaultServiceIds: [],
          programServiceMap: {},
          heading: "Complete synthetic payment",
          description: "Disposable browser-test invoice only.",
        },
      },
    },
    create: {
      organizationId: org.id,
      content: {
        billing: {
          enabled: true,
          mode: "assigned_only",
          allowYearlyToggle: false,
          defaultServiceIds: [],
          programServiceMap: {},
          heading: "Complete synthetic payment",
          description: "Disposable browser-test invoice only.",
        },
      },
    },
  });
  const simulatedInvoice = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      clientId: lead.id,
      number: "QA-SIMULATED-STRIPE",
      status: "OPEN",
      subtotalCents: 12500,
      totalCents: 12500,
      lineItems: {
        create: {
          description: "Synthetic coaching invoice",
          quantity: 1,
          unitPriceCents: 12500,
          totalCents: 12500,
        },
      },
    },
  });
  await athlete.goto(origin + "/onboarding");
  await athlete.getByRole("heading", { name: "Onboarding saved", exact: true }).waitFor();
  await athlete.getByRole("button", { name: "Continue to plan", exact: true }).click();
  const simulatedPayment = athlete.waitForResponse(
    (res: BrowserResponse) =>
      res.url() === origin + "/api/onboarding/billing/simulate-payment" &&
      res.request().method() === "POST",
  );
  await athlete.getByRole("checkbox", { name: "Simulate successful Stripe payment" }).check();
  await checked(await simulatedPayment, 200);
  await athlete.getByText("Successful Stripe payment simulated", { exact: true }).waitFor();
  const paidInvoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: simulatedInvoice.id },
    include: { payments: true },
  });
  assert.equal(paidInvoice.status, "PAID");
  assert.equal(paidInvoice.amountPaidCents, 12500);
  assert.equal(paidInvoice.payments.length, 1);
  assert.equal(paidInvoice.payments[0].status, "SUCCEEDED");
  assert.equal(paidInvoice.payments[0].method, "SIMULATED_STRIPE");
  assert.equal(await prisma.auditEvent.count({ where: {
    organizationId: org.id,
    actorId: user.id,
    action: "payment.succeeded_simulated",
    entityId: simulatedInvoice.id,
  } }), 1);
  pass("athlete checks the simulated Stripe success control; invoice, payment and audit records agree");

  const reminderPath = origin + "/api/client/reminders";
  assert.deepEqual(await checked(await ac.request.get(reminderPath), 200), { available: false, publicKey: null });
  assert.deepEqual(await checked(await cp.request.get(reminderPath), 403), { code: "unavailable" });
  assert.deepEqual(await checked(await bc.request.get(reminderPath), 403), { code: "unavailable" });
  const blockedOrigin = await ac.request.post(reminderPath, {
    headers: { Origin: "https://another-origin.example.test", "Sec-Fetch-Site": "cross-site" },
    data: {},
  });
  assert.equal(blockedOrigin.status(), 403, await blockedOrigin.text());
  const runnerPath = origin + "/api/internal/reminder-push";
  const blockedAthleteRunner = await ac.request.post(runnerPath);
  assert.equal(blockedAthleteRunner.status(), 403, await blockedAthleteRunner.text());
  const closedRunner = await cp.request.post(runnerPath, {
    headers: { Authorization: "Bearer unused-disposable-fixture-token" },
  });
  assert.deepEqual(await checked(closedRunner, 404), { code: "unavailable" });
  pass("real reminder endpoints fail closed, exclude coach and lead sessions, and refuse cross-site opt-in");

  const marker = "24266d27-7ba5-40b0-b833-eab8eb44894f";
  const unrelated = "24266d27-7ba5-40b0-b833-eab8eb448950";
  const openUrl = origin + "/api/client/reminders/open";
  const recent = new Date(Date.now() - 120_000);
  await prisma.reminderDelivery.createMany({ data: [
    { id: marker, organizationId: org.id, userId: user.id, deviceId: "fixture-dev", dedupeKey: "fixture-day",
      kind: "PROGRAM", status: "ACCEPTED", createdAt: recent, acceptedAt: recent, targets: [] },
    { id: unrelated, organizationId: org.id, userId: otherAthlete.id, deviceId: "other-dev", dedupeKey: "fixture-day",
      kind: "PROGRAM", status: "ACCEPTED", createdAt: recent, acceptedAt: recent, targets: [] },
  ] });
  const clickOptions = { headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" }, data: { id: marker } };
  try {
    await checked(await cp.request.post(openUrl, clickOptions), 403);
    await checked(await ac.request.post(openUrl, { ...clickOptions, headers: { Origin: "https://unrelated.example.test", "Sec-Fetch-Site": "cross-site" } }), 403);
    await checked(await ac.request.post(openUrl, { ...clickOptions, data: { id: unrelated } }), 200);
    assert.equal((await prisma.reminderDelivery.findUniqueOrThrow({ where: { id: unrelated } })).openedAt, null);
    assert.equal((await prisma.reminderDelivery.findUniqueOrThrow({ where: { id: marker } })).openedAt, null);
    await checked(await ac.request.post(openUrl, clickOptions), 200);
    const opened = (await prisma.reminderDelivery.findUniqueOrThrow({ where: { id: marker } })).openedAt;
    assert(opened);
    await checked(await ac.request.post(openUrl, clickOptions), 200);
    assert.equal((await prisma.reminderDelivery.findUniqueOrThrow({ where: { id: marker } })).openedAt?.getTime(), opened.getTime());
  } finally {
    await prisma.reminderDelivery.deleteMany({ where: { id: { in: [marker, unrelated] } } });
  }
  pass("reminder tap telemetry accepts only the first same-origin authenticated delivery-owner tap");

  const { verifyProgramReminderBrowser } = await import("./program-reminders-browser.mjs");
  await verifyProgramReminderBrowser({ browser, phone, athleteContext: ac, athleteId: user.id, origin });
  const leadNotifications = await bc.newPage();
  try {
    await leadNotifications.goto(origin + "/profile#notifications");
    const panel = leadNotifications.getByRole("region", { name: "Notifications", exact: true });
    await panel.getByText(/available when your athlete account is active/).waitFor();
    assert.equal(await panel.getByRole("button", { name: "Enable reminders" }).count(), 0);
  } finally {
    await leadNotifications.close();
  }
  pass("Today links to Profile notifications; phone setup, opt-in boundaries, device opt-out and inactive account guidance pass");


  const reviewPage = await cp.newPage();
  const reviewAthleteContext = await browser.newContext(phone);
  try {
    await reviewPage.setViewportSize({ width: 390, height: 844 });
    const reviewAthlete = await createUser("template-review@example.test", "CLIENT");
    const { verifyTemplateSaveReview } = await import("./template-save-review.mjs");
    await verifyTemplateSaveReview({
      page: reviewPage, prisma, origin, organizationId: org.id, timezone, report: pass,
      selectedUserId: reviewAthlete.id,
      openSelectedAthlete: async () => {
        await login(reviewAthleteContext, reviewAthlete.email, "client");
        return reviewAthleteContext.newPage();
      },
    });
  } finally {
    await reviewPage.close();
    await reviewAthleteContext.close();
  }

  // Both browser engines drive the same controls a coach sees and verify
  // persisted assignment dates plus the athlete's resulting week schedule.
  const recurrenceUser = await createUser("recurrence@example.test", "CLIENT");
  const recurrenceClient = await prisma.client.create({ data: {
    organizationId: org.id, userId: recurrenceUser.id, status: "ACTIVE",
    firstName: "Recurring", lastName: "Fixture",
  } });
  const editor = await cp.newPage();
  if (isWebKit) await editor.setViewportSize({ width: 1024, height: 768 });
  const recurringContext = await browser.newContext(phone);
  try {
    const createTemplate = async (kind: "Habit" | "Nutrition", name = "QA recurring " + kind) => {
      await editor.goto(origin + (kind === "Habit" ? "/habits" : "/nutrition"));
      await editor.getByRole("button", { name: `New ${kind.toLowerCase()} template` }).click();
      await editor.getByPlaceholder(`${kind} template name`).fill(name);
      await editor.getByLabel("Duration in weeks").fill(kind === "Habit" ? "12" : "9");
      const created = editor.waitForResponse((r: BrowserResponse) => r.url() === origin + "/api/programs" && r.request().method() === "POST");
      await editor.getByRole("button", { name: "Create template" }).click();
      const result = await checked(await created, 201);
      await editor.reload();
      await editor.getByRole("combobox", { name: "Template", exact: true }).selectOption(String(result.id));
      return String(result.id);
    };
    const addRule = async (kind: "Habit" | "Nutrition", name: string, start: number, weekRepeat: boolean, day: string, title: string, target: string) => {
      await editor.getByRole("button", { name: "New program day" }).click();
      await editor.getByLabel("Day name").fill(name);
      const length = kind === "Habit" ? 12 : 9;
      const availableWeeks = Array.from({ length }, (_, i) => String(i + 1));
      const week = editor.getByRole("combobox", { name: "Week", exact: true });
      const fromWeek = editor.getByRole("combobox", { name: "From week", exact: true });
      assert.deepEqual(await week.locator("option").allTextContents(), [...availableWeeks, "Every week"]);
      assert.equal(await fromWeek.count(), 0);
      await editor.getByText(`This template has ${length} weeks.`, { exact: true }).waitFor();
      await week.selectOption(weekRepeat ? "every" : String(start));
      if (weekRepeat) {
        assert.deepEqual(await fromWeek.locator("option").allTextContents(), availableWeeks);
        assert.equal(await fromWeek.inputValue(), "1");
        if (start > 1) await fromWeek.selectOption(String(start));
      }
      await editor.getByLabel("Day", { exact: true }).selectOption(day);
      const saved = editor.waitForResponse((r: BrowserResponse) => templateReviewCommitted(r, "createRoutine"));
      await editor.getByRole("button", { name: "Add day", exact: true }).click();
      await checked(await saved, 200);
      const card = editor.getByRole("region", { name, exact: true });
      const weekText = weekRepeat ? `Every week from week ${start}` : `Week ${start}`;
      await card.getByText(`${weekText} · ${day === "daily" ? "Daily" : "Day " + day}`, { exact: true }).waitFor();
      await card.getByLabel(kind === "Habit" ? "Habit" : "Nutrition item", { exact: true }).fill(title);
      await card.getByLabel("Target", { exact: true }).fill(target);
      const itemSaved = editor.waitForResponse((r: BrowserResponse) => templateReviewCommitted(r, "addItem"));
      await card.getByRole("button", { name: "Add", exact: true }).click();
      await checked(await itemSaved, 200);
      await card.getByText(target, { exact: true }).waitFor();
      return (await prisma.routine.findFirstOrThrow({ where: { organizationId: org.id, name } })).id;
    };
    const habitProgramId = await createTemplate("Habit");
    await addRule("Habit", "Baseline steps", 1, true, "daily", "Steps", "6000 steps");
    await addRule("Habit", "Morning sunlight", 1, true, "daily", "Sunlight", "10 minutes");
    const raised = await addRule("Habit", "Raise steps", 7, true, "daily", "Steps", "8000 steps");
    await addRule("Habit", "Single-day exception", 7, false, "1", "Steps", "9000 steps");
    const nutritionProgramId = await createTemplate("Nutrition");
    await addRule("Nutrition", "Daily hydration", 1, true, "daily", "Hydration", "64 oz");
    await addRule("Nutrition", "Weekly hydration override", 7, true, "3", "Hydration", "80 oz");
    const forbiddenRule = { action: "createRoutine", programId: habitProgramId,
      type: "HABIT", name: "Not allowed", week: 1, day: 1, everyWeek: true, daily: true };
    assert.equal((await ac.request.post(origin + "/api/program-routines", { data: forbiddenRule })).status(), 403);
    assert.equal((await oc.request.post(origin + "/api/program-routines", { data: forbiddenRule })).status(), 404);
    assert.equal((await cp.request.post(origin + "/api/program-routines", { data: { ...forbiddenRule, week: 13 } })).status(), 400);

    const starts = new Date(wall(new Date()).slice(0, 10) + "T12:00:00Z");
    // A full twelve-week recurrence starts on Sunday in the new assignment calendar.
    starts.setUTCDate(starts.getUTCDate() - starts.getUTCDay() - 6 * 7);
    const { id } = await checked(await cp.request.post(origin + "/api/workouts/assign", { data: {
      clientId: recurrenceClient.id, habitProgramId, nutritionProgramId, startsOn: starts.toISOString().slice(0, 10),
    } }), 201);
    const assigned = await prisma.assignedRoutine.findMany({
      where: { programAssignmentId: String(id) }, include: { items: true }, orderBy: [{ type: "asc" }, { dayOffset: "asc" }],
    });
    const indexed = (type: "HABIT" | "NUTRITION") => assigned.filter((entry) => entry.type === type && (type !== "HABIT" || entry.items[0]?.title === "Steps")).map((entry) => {
      assert.equal(entry.items.length, 1);
      return [entry.dayOffset, entry.items[0].target];
    });
    assert.deepEqual(indexed("HABIT"), Array.from({ length: 84 }, (_, day) => [day, day === 42 ? "9000 steps" : day >= 42 ? "8000 steps" : "6000 steps"]));
    assert.deepEqual(indexed("NUTRITION"), Array.from({ length: 63 }, (_, day) => [day, day >= 42 && day % 7 === 2 ? "80 oz" : "64 oz"]));
    // Removing a source entry after assignment must not remove the athlete's snapshot.
    const blockedDelete=await cp.request.post(origin + "/api/program-routines", { data: { action: "deleteRoutine", id: raised } });
    assert.equal(blockedDelete.status(),409);
    assert(await prisma.routine.findUnique({where:{id:String(raised)}}),"Legacy source edit was blocked");
    // Simulate a pre-review legacy template deletion only in this disposable fixture.
    await prisma.routine.delete({where:{id:String(raised)}});
    await login(recurringContext, recurrenceUser.email, "client");
    const view = await recurringContext.newPage();
    await view.goto(origin + "/coaching?section=habits");
    const habitSchedule = view.locator("section").filter({ has: view.getByRole("heading", { name: "Habit schedule", exact: true }) });
    const stepRow = habitSchedule.locator("details").filter({ has: view.locator("summary").filter({ hasText: "Steps" }) });
    await stepRow.locator("summary").waitFor();
    assert.equal(await stepRow.count(), 1);
    assert.equal(await stepRow.getAttribute("open"), null);
    await stepRow.locator("summary").click();
    await stepRow.getByText("Weeks 1–6", { exact: true }).waitFor();
    await stepRow.getByText("Daily · 6000 steps", { exact: true }).waitFor();
    await stepRow.getByText("Week 7", { exact: true }).waitFor();
    await stepRow.getByText("Mon · 9000 steps", { exact: true }).waitFor();
    await stepRow.getByText("Tue, Wed, Thu, Fri, Sat, Sun · 8000 steps", { exact: true }).waitFor();
    await stepRow.getByText("Daily · 8000 steps", { exact: true }).waitFor();
    const sunlightRow = habitSchedule.locator("details").filter({ has: view.locator("summary").filter({ hasText: "Sunlight" }) });
    await sunlightRow.locator("summary").waitFor();
    assert.equal(await sunlightRow.getAttribute("open"), null);
    assert.equal(await habitSchedule.locator("details").count(), 2);
    await sunlightRow.locator("summary").click();
    await sunlightRow.getByText("Weeks 1–12", { exact: true }).waitFor();
    await sunlightRow.getByText("Daily · 10 minutes", { exact: true }).waitFor();
    await view.goto(origin + "/coaching?section=nutrition");
    const weekNutrition = view.locator("section").filter({ has: view.getByRole("heading", { name: "This week", exact: true }) });
    await weekNutrition.getByText("80 oz", { exact: true }).waitFor();
    assert.equal(await weekNutrition.getByText("64 oz", { exact: true }).count(), 6);

    // Jon’s target-only flow: save the daily macros once, add no program
    // day or item, assign, and check both athlete views in the browser.
    const targetsOnlyTemplateId = await createTemplate("Nutrition", "QA daily nutrition targets");
    const dailyNutritionValues = [
      ["Calories", "2400", "2400 kcal"],
      ["Protein (g)", "231", "231 g"],
      ["Carbs (g)", "250", "250 g"],
      ["Fat (g)", "70", "70 g"],
      ["Water (oz)", "120", "120 oz"],
    ] as const;
    for (const [label, value] of dailyNutritionValues) {
      await editor.getByLabel(label, { exact: true }).fill(value);
    }
    const targetSave = editor.waitForResponse((r: BrowserResponse) =>
      templateReviewCommitted(r, "setNutritionDefaults"));
    await editor.getByRole("button", { name: "Save template targets" }).click();
    await checked(await targetSave, 200);
    await editor.getByText("No extra items scheduled. You can assign this template with just daily targets.", { exact: true }).waitFor();
    await editor.reload();
    await editor.getByRole("combobox", { name: "Template", exact: true }).selectOption(targetsOnlyTemplateId);
    assert.equal(await editor.getByLabel("Protein (g)", { exact: true }).inputValue(), "231");

    const targetUser = await createUser("daily-nutrition-targets@example.test", "CLIENT");
    const targetClient = await prisma.client.create({ data: {
      organizationId: org.id, userId: targetUser.id, status: "ACTIVE",
      firstName: "Macro", lastName: "Fixture",
    } });
    // Conflicting direct target verifies the saved template wins for assigned fields.
    await prisma.nutritionPlan.create({ data: { clientId: targetClient.id, proteinGrams: 140 } });
    const targetAssignment = await checked(await cp.request.post(origin + "/api/workouts/assign", { data: {
      clientId: targetClient.id, nutritionProgramId: targetsOnlyTemplateId, startsOn: starts.toISOString().slice(0, 10),
    } }), 201);
    assert.equal(await prisma.assignedRoutine.count({ where: { programAssignmentId: String(targetAssignment.id) } }), 0);
    // One Save updates the inherited target from tomorrow, not Today.
    await editor.getByLabel("Protein (g)", { exact: true }).fill("200");
    const updateTarget = editor.waitForResponse((r: BrowserResponse) =>
      templateReviewCommitted(r, "setNutritionDefaults"));
    await editor.getByRole("button", { name: "Save template targets" }).click();
    const macroReview = editor.getByRole("dialog", { name: "Review template changes", exact: true });
    await macroReview.getByRole("region", { name: "Change preview", exact: true }).getByText(/231.*200/).waitFor();
    await macroReview.getByRole("button", { name: "Save changes", exact: true }).click();
    await checked(await updateTarget, 200);
    await macroReview.waitFor({ state: "hidden" });
    const proteinUpdate = await prisma.programAssignmentOverride.findFirstOrThrow({ where: {
      programAssignmentId: String(targetAssignment.id), category: "NUTRITION_TEMPLATE", field: "proteinGrams",
    } });
    const actualToday = new Date(wall(new Date()).slice(0, 10) + "T12:00:00Z");
    const tomorrow = new Date(actualToday.getTime() + 86400000).toISOString().slice(0, 10);
    assert.equal(proteinUpdate.effectiveOn?.toISOString().slice(0, 10), tomorrow);
    assert.equal((proteinUpdate.value as { target?: number }).target, 200);


    const targetContext = await browser.newContext(phone);
    try {
      await login(targetContext, targetUser.email, "client");
      const targetView = await targetContext.newPage();
      await targetView.goto(origin + "/coaching?section=nutrition");
      const today = targetView.locator("section").filter({
        has: targetView.getByRole("heading", { name: "Today’s nutrition", exact: true }),
      });
      const weeklyTargets = targetView.getByRole("region", { name: "Daily nutrition targets", exact: true });
      for (const [, , target] of dailyNutritionValues) {
        await today.getByText("Target: " + target, { exact: true }).waitFor();
        const weeklyValue = weeklyTargets.locator("dd").filter({ hasText: new RegExp(target + "$") });
        await weeklyValue.waitFor();
        assert.equal(await weeklyValue.count(), 1);
        assert.equal(await weeklyValue.evaluate((el: Element) => el.lastChild?.textContent?.trim()), target);
      }
      if (actualToday.getUTCDay() !== 6) {
        const updatedWeekValue = weeklyTargets.getByTestId("weekly-nutrition-proteinGrams").locator("dd").filter({ hasText: /200 g$/ });
        await updatedWeekValue.waitFor();
        assert.equal(await updatedWeekValue.evaluate((el: Element) => el.lastChild?.textContent?.trim()), "200 g");
      }
      assert.equal(await today.getByText("Target: 140 g", { exact: true }).count(), 0);
      assert.equal(await today.getByText("Target: 200 g", { exact: true }).count(), 0);
      await targetView.getByText("No extra items scheduled this week.", { exact: true }).waitFor();
    } finally {
      await targetContext.close();
    }
    pass("daily macro Save keeps Today’s inherited target and updates eligible future days without extra routines");
    // Run assignment edits only after the athlete verifies the pre-edit schedule.
    const { verifyCoachAssignedHabits } = await import("./coach-assigned-habits.mjs");
    await verifyCoachAssignedHabits({ page: editor, origin, clientId: recurrenceClient.id, assignmentId: String(id) });
    pass("coach assigned habits collapse by name and preserve independent day edits");
    const { verifyCoachTemplateAdditions } = await import("./coach-template-additions.mjs");
    await verifyCoachTemplateAdditions({ page: editor, origin, clientId: recurrenceClient.id, assignmentId: String(id) });
    pass("coach preview and explicit apply stay on the selected assignment and date");
    // Preview/apply only newly-authored source IDs on future dates; do not
    // overwrite manually changed, removed, or frozen assignment rows.
    const additionUrl = origin + "/api/program-assignments/" + id + "/template-additions";
    const headers = { origin };
    const requestAddition = (data: unknown) => cp.request.post(additionUrl, { data, headers });
    const protectedToday = wall(new Date()).slice(0, 10);
    const firstFuture = new Date(protectedToday + "T12:00:00Z");
    firstFuture.setUTCDate(firstFuture.getUTCDate() + 1);
    const firstFutureKey = firstFuture.toISOString().slice(0, 10);
    const daysFromStart = Math.round((firstFuture.getTime() - starts.getTime()) / (24 * 3600000));
    const firstFutureOffset = Math.floor(daysFromStart / 7) * 7 + (firstFuture.getUTCDay() + 6) % 7;
    const assignedDateForOffset = (offset:number) => new Date(starts.getTime() + (Math.floor(offset/7)*7+(offset%7+1)%7)*86400000).toISOString().slice(0,10);
    const frozenBefore = (await prisma.programAssignment.findUniqueOrThrow({ where: { id: String(id) } })).templateSnapshot;
    const morningSource = await prisma.routine.findFirstOrThrow({ where: { programId: habitProgramId, name: "Morning sunlight" } });
    const removedDay = await prisma.assignedRoutine.findFirstOrThrow({ where: { programAssignmentId: String(id), sourceRoutineId: morningSource.id, dayOffset: firstFutureOffset } });
    await prisma.assignedRoutine.update({ where: { id: removedDay.id }, data: { active: false } });
    const manualDay = await prisma.assignedRoutine.create({ data: { programAssignmentId: String(id), type: "HABIT", name: "Manual fixture", dayOffset: firstFutureOffset,
      items: { create: { title: "  New water walk  ", target: "Manual", active: false } },
    } });
    const createRule = async (programId: string, type: "HABIT" | "NUTRITION", name: string) => {
      return checked(await cp.request.post(origin + "/api/program-routines", { data: {
        action: "createRoutine", programId, type, name, week: 7, day: 1, everyWeek: true, daily: true,
      } }), 200);
    };
    // Deliberately create historical unsynced source drift to exercise explicit
    // backfill. Production legacy writers are blocked by the linked-plan guard.
    const addNew = async (routineId: unknown, type: "HABIT" | "NUTRITION", title: string, target: string) => {
      const last=await prisma.routineItem.findFirst({where:{routineId:String(routineId)},orderBy:{sortOrder:"desc"}});
      return prisma.routineItem.create({data:{routineId:String(routineId),type,title,target,sortOrder:(last?.sortOrder||0)+1}});
    };
    const newHabitRule = await createRule(habitProgramId, "HABIT", "QA template additions");
    const walk = await addNew(newHabitRule.id, "HABIT", "New water walk", "10 minutes");
    await addNew(newHabitRule.id, "HABIT", "Sunlight", "20 minutes");
    const morning = await addNew(morningSource.id, "HABIT", "Fresh morning movement", "3 minutes");
    assert.equal((await ac.request.post(additionUrl, { headers, data: { action: "preview" } })).status(), 403);
    assert.equal((await oc.request.post(additionUrl, { headers, data: { action: "preview" } })).status(), 404);
    assert.equal((await cp.request.post(additionUrl, { headers: { origin: "https://example.test" }, data: { action: "preview" } })).status(), 403);
    assert.equal((await requestAddition({ action: "preview", fromDate: protectedToday })).status(), 400);
    const initial = await checked(await requestAddition({ action: "preview" }), 200);
    assert.equal(initial.earliestDate, firstFutureKey);
    const grouped = initial.additions as { title: string; dates: string[] }[];
    assert.deepEqual(new Set(grouped.map(({ title }) => title)), new Set(["New water walk", "Fresh morning movement"]));
    assert.equal(grouped.every(({ dates }) => dates.every((date) => date > firstFutureKey)), true);
    assert((initial.skips as { reason: string }[]).some(({ reason }) => reason === "changedSchedule"));
    assert.equal(await prisma.assignedRoutineItem.count({ where: { sourceItemId: String(walk.id) } }), 0);

    const newNutritionRule = await createRule(nutritionProgramId, "NUTRITION", "QA meal addition");
    const meal = await addNew(newNutritionRule.id, "NUTRITION", "Snack before practice", "1 serving");
    const stale = { action: "apply", fromDate: initial.fromDate, previewToken: initial.previewToken };
    assert.equal((await requestAddition(stale)).status(), 409);
    const fresh = await checked(await requestAddition({ action: "preview" }), 200);
    const planned = fresh.additions as { title: string; dates: string[] }[];
    assert.deepEqual(new Set(planned.map(({ title }) => title)), new Set(["New water walk", "Fresh morning movement", "Snack before practice"]));
    const apply = { action: "apply", fromDate: fresh.fromDate, previewToken: fresh.previewToken };
    const applied = await checked(await requestAddition(apply), 200);
    assert.equal(applied.applied, planned.reduce((sum, entry) => sum + entry.dates.length, 0));
    assert.deepEqual(await checked(await requestAddition(apply), 200), applied);
    assert.equal(await prisma.programAssignmentEvent.count({ where: { programAssignmentId: String(id), type: "TEMPLATE_ADDITIONS" } }), 1);
    for (const { title, dates } of planned) {
      const sourceId = title === "New water walk" ? walk.id : title === "Fresh morning movement" ? morning.id : meal.id;
      const rows = await prisma.assignedRoutineItem.findMany({ where: { sourceItemId: String(sourceId), assignedRoutine: { programAssignmentId: String(id) } } });
      assert.equal(rows.length, dates.length);
    }
    assert.deepEqual((await prisma.programAssignment.findUniqueOrThrow({ where: { id: String(id) } })).templateSnapshot, frozenBefore);
    assert.equal((await prisma.assignedRoutineItem.findFirstOrThrow({ where: { assignedRoutineId: manualDay.id } })).active, false);
    assert.deepEqual((await checked(await requestAddition({ action: "preview" }), 200)).additions, []);
    await prisma.programAssignment.update({ where: { id: String(targetAssignment.id) }, data: { templateSnapshot: {version:0} } });
    const legacy = await checked(await cp.request.post(origin + "/api/program-assignments/" + targetAssignment.id + "/template-additions", {
      headers, data: { action: "preview" },
    }), 200);
    assert.deepEqual(legacy.additions, []);
    assert.deepEqual(legacy.skips, [{ reason: "legacyAssignment", count: 1 }]);
    assert.equal(legacy.previewToken, "");
    pass("template addition API proves same-tenant coach preview, protected dates and removals, stale and repeated apply, both routine types and frozen snapshots");

    // A new source item must travel through the real browser UI and authorized
    // endpoint after the independent API fixture has finished its assertions.
    const uiRule = await createRule(habitProgramId, "HABIT", "QA frontend propagation");
    const uiItem = await addNew(uiRule.id, "HABIT", "UI-added routine", "4 minutes");
    await editor.goto(origin + "/clients/" + recurrenceClient.id + "/programs/" + id);
    const uiSummary = editor.getByText("Apply template additions", { exact: true });
    await uiSummary.click();
    const uiControls = uiSummary.locator("..");
    const uiResponse = editor.waitForResponse((r: BrowserResponse) =>
      r.url() === additionUrl && r.request().method() === "POST");
    await uiControls.getByRole("button", { name: "Preview additions", exact: true }).click();
    const uiPlan = await checked(await uiResponse, 200);
    assert.equal(uiPlan.fromDate, firstFutureKey);
    const uiEntries = uiPlan.additions as { title: string; dates: string[] }[];
    assert.deepEqual(uiEntries.map((entry) => entry.title), ["UI-added routine"]);
    assert.equal(uiEntries[0].dates.length > 0, true);
    assert.equal(uiEntries[0].dates.every((date) => date >= firstFutureKey), true);
    const uiPreview = uiControls.getByRole("region", { name: "Template additions preview", exact: true });
    await uiPreview.getByText("UI-added routine", { exact: true }).waitFor();
    await uiPreview.getByText(new RegExp("^" + uiEntries[0].dates.length + " scheduled items? to add$")).waitFor();
    assert.equal(await prisma.assignedRoutineItem.count({ where: { sourceItemId: String(uiItem.id) } }), 0);
    const uiApplied = editor.waitForResponse((r: BrowserResponse) =>
      r.url() === additionUrl && r.request().method() === "POST");
    await uiPreview.getByRole("button", { name: "Apply to this assignment", exact: true }).click();
    const uiReceipt = await checked(await uiApplied, 200);
    assert.equal(uiReceipt.applied, uiEntries[0].dates.length);
    await uiControls.getByText(new RegExp("^Added " + uiEntries[0].dates.length + " scheduled items? to this assignment")).waitFor();
    const selected = await prisma.assignedRoutineItem.findMany({ where: { sourceItemId: String(uiItem.id) }, include: { assignedRoutine: true } });
    assert.equal(selected.length, uiEntries[0].dates.length);
    assert.equal(selected.every((row) => row.assignedRoutine.programAssignmentId === id && assignedDateForOffset(row.assignedRoutine.dayOffset) >= firstFutureKey), true);
    assert.deepEqual((await prisma.programAssignment.findUniqueOrThrow({ where: { id: String(id) } })).templateSnapshot, frozenBefore);
    pass("coach UI previews and applies real template additions only to the selected assignment from tomorrow");

  } finally {
    await editor.close();
    await recurringContext.close();
  }
  pass("habit and nutrition recurrence controls, future changes, one-day exceptions, athlete rendering and frozen assignments");

  if (isWebKit) {
    // iPhone viewport and user agent with the actual WebKit engine. These are
    // browser checks, not OS installation or iPhone hardware certification.
    await athlete.goto(origin + "/open");
    await athlete.waitForURL("**/dashboard");
    const athleteGuide = athlete.getByRole("dialog");
    const dismiss = athleteGuide.getByRole("button", { name: "Skip guide", exact: true });
    await dismiss.waitFor();
    await dismiss.click();
    await athleteGuide.waitFor({ state: "hidden" });
    const athleteNav = athlete.getByRole("navigation", { name: "Athlete navigation" });
    await athleteNav.getByRole("link", { name: "You", exact: true }).tap();
    await athlete.waitForURL("**/profile");
    await athlete.getByRole("switch", { name: "Optional coaching data" }).waitFor();
    await athleteNav.getByRole("link", { name: "Today", exact: true }).tap();
    await athlete.waitForURL("**/dashboard");
    await athlete.reload();
    await athleteNav.getByRole("link", { name: "Today", exact: true }).waitFor();

    await coach.goto(origin + "/open");
    await coach.waitForURL("**/dashboard");
    const coachGuide = coach.getByRole("dialog");
    const coachDismiss = coachGuide.getByRole("button", { name: "Skip guide", exact: true });
    await coachDismiss.waitFor();
    await coachDismiss.click();
    await coachGuide.waitFor({ state: "hidden" });
    const coachMenu = coach.locator("header details > summary").filter({ hasText: "Menu" });
    await coachMenu.tap();
    await coach.locator("header details").getByRole("link", { name: "Schedule", exact: true }).tap();
    await coach.waitForURL("**/calendar");
    assert.equal(await coach.locator('nav[aria-label="Athlete navigation"]').count(), 0);
    assert.equal(await athlete.getByRole("link", { name: "Schedule", exact: true }).count(), 0);
    const storedAthlete = await checked(await ac.request.get(origin + "/api/auth/session"), 200);
    const storedCoach = await checked(await cp.request.get(origin + "/api/auth/session"), 200);
    assert.equal((storedAthlete.user as { role: string }).role, "CLIENT");
    assert.equal((storedCoach.user as { role: string }).role, "OWNER");
    const untouched = await browser.newContext({ ...phone });
    try {
      const landing = await untouched.newPage();
      await landing.goto(origin + "/open");
      await landing.getByRole("heading", { name: "Open your workspace" }).waitFor();
      assert.equal(Boolean((await checked(await untouched.request.get(origin + "/api/auth/session"), 200)).user), false);
    } finally { await untouched.close(); }
    pass("WebKit iPhone profile: invite and login, exact install entry and icons, role-aware touch navigation, reload persistence, isolated fresh context");
  } else {

  const now = new Date();
  const today = wall(now).slice(0, 10);
  const monday = new Date(today + "T12:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const post = (path: string, data: unknown) => cp.request.post(origin + path, { data });
  const program = await checked(await post("/api/workouts/programs", { name: "QA program", description: "Disposable", durationWeeks: 4 }), 201);
  await checked(await post("/api/workouts/programs/" + program.id + "/revision", {
    name: "QA program", durationWeeks: 4, phaseName: "Base", phaseStage: "START", startWeek: 1, endWeek: 4, trackKey: "STANDARD",
    workouts: [{ name: "QA workout", dayLabel: "Monday", scheduledDays: [1], sessionFocus: "Full Body", exercises: [{ movement: "QA movement", sets: "1", reps: "8" }] }],
  }), 200);
  const { id: assignmentId } = await checked(await post("/api/workouts/assign", { clientId: lead.id, workoutProgramId: program.id, startsOn: monday.toISOString().slice(0, 10) }), 201);
  const template = await prisma.assignedWorkoutTemplate.findFirstOrThrow({ where: { programAssignmentId: String(assignmentId) }, include: { exercises: true } });
  assert.equal(template.exercises[0].movement, "QA movement");

  // The coach's assigned-program editor starts compact and keeps a session open through Save.
  await coach.goto(origin + "/clients/" + lead.id + "/programs/" + assignmentId);
  const workoutSummary = coach.locator("details > summary").filter({ hasText: "QA workout" });
  await workoutSummary.waitFor();
  const workoutCard = workoutSummary.locator("..");
  const workoutSave = workoutCard.getByRole("button", { name: "Save", exact: true }).first();
  const exerciseForm = workoutCard.getByRole("button", { name: "Add exercise", exact: true });
  assert.match(await workoutSummary.innerText(), /Monday · weeks 1–4/);
  assert.match(await workoutSummary.innerText(), /1 exercise/);
  assert.equal(await workoutCard.getAttribute("open"), null);
  assert.equal(await exerciseForm.isVisible(), false);
  await workoutSummary.click();
  await exerciseForm.waitFor();
  await workoutCard.getByLabel("Session name", { exact: true }).fill("QA workout revised");
  await workoutSave.click();
  await workoutSummary.getByText("QA workout revised", { exact: true }).waitFor();
  assert.notEqual(await workoutCard.getAttribute("open"), null);
  await workoutSummary.click();
  assert.equal(await workoutCard.getAttribute("open"), null);
  assert.equal(await exerciseForm.isVisible(), false);
  pass("coach assigned workout collapses, keeps editing controls inside, and stays open after saving");


  let startAt = new Date(Math.floor(now.getTime() / 60000) * 60000 + 3600000);
  if (wall(startAt).slice(0, 10) !== wall(new Date(startAt.getTime() + 75 * 60000)).slice(0, 10)) {
    startAt = new Date(startAt.getTime() + 3 * 3600000);
  }
  const start = wall(startAt), end = wall(new Date(startAt.getTime() + 45 * 60000));
  await coach.goto(origin + "/calendar?week=" + start.slice(0, 10));
  await coach.getByRole("button", { name: "Add appointment", exact: true }).click();
  const form = coach.locator("form").filter({ has: coach.getByRole("button", { name: "Save appointment" }) });
  await form.getByLabel("Title").fill("QA appointment");
  await form.getByLabel("Athlete").selectOption(lead.id);
  await form.getByLabel("Trainer").selectOption(owner.id);
  await form.getByLabel("Start date").fill(start.slice(0, 10));
  await form.getByLabel("Start time").fill(start.slice(11));
  if (start.slice(0, 10) !== end.slice(0, 10)) await form.getByLabel(/End date/).fill(end.slice(0, 10));
  await form.getByLabel("End time").fill(end.slice(11));
  const invalid = await form.locator(":invalid").evaluateAll((controls: HTMLInputElement[]) => controls.map((input) => [input.name, input.value, input.validationMessage]));
  assert.deepEqual(invalid, [], "Calendar form fields must be browser-valid before submitting");
  const posted = coach.waitForResponse((res: BrowserResponse) => res.url() === origin + "/api/calendar" && res.request().method() === "POST");
  await form.getByRole("button", { name: "Save appointment" }).click();
  const created = await checked(await posted.catch(async (error: unknown) => {
    throw new Error("Calendar form did not submit; current form message: " + (await form.getByRole("alert").allTextContents()).join(" "), { cause: error });
  }), 201);
  assert.equal(Date.parse(String(created.startsAt)), startAt.getTime());
  assert.equal((await post("/api/calendar", { title: "Overlap", clientId: lead.id, trainerId: owner.id, type: "SESSION", start, end })).status(), 409);
  await athlete.goto(origin + "/dashboard");
  await athlete.getByText("Within 24 hours", { exact: true }).waitFor();
  const reminder = athlete.getByRole("listitem").filter({ hasText: "QA appointment" });
  await reminder.getByText(appointmentLabel(startAt), { exact: true }).waitFor();
  assert.equal(await athlete.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), "Asia/Tokyo");
  assert.equal(await coach.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), "America/Los_Angeles");
  const other = await bc.newPage(); await other.goto(origin + "/dashboard");
  assert.equal(await other.getByText("QA appointment", { exact: true }).count(), 0);
  const moved = new Date(startAt.getTime() + 48 * 3600000);
  const movedStart = wall(moved), movedEnd = wall(new Date(moved.getTime() + 45 * 60000));
  const appointment = coach.locator("article").filter({ hasText: "QA appointment" }).first();
  await appointment.getByRole("button", { name: "Reschedule", exact: true }).click();
  const edit = coach.locator("form").filter({ has: coach.getByRole("button", { name: "Save appointment" }) });
  await edit.getByLabel("Start date").fill(movedStart.slice(0, 10));
  await edit.getByLabel("Start time").fill(movedStart.slice(11));
  await edit.getByLabel(/End date/).fill(movedEnd.slice(0, 10) === movedStart.slice(0, 10) ? "" : movedEnd.slice(0, 10));
  await edit.getByLabel("End time").fill(movedEnd.slice(11));
  const movedResponse = coach.waitForResponse((res: BrowserResponse) => res.url() === origin + "/api/calendar/" + created.id && res.request().method() === "PATCH");
  await edit.getByRole("button", { name: "Save appointment" }).click();
  const rec = await checked(await movedResponse, 200);
  assert.equal(rec.ok, true);
  assert.equal((await prisma.calendarEvent.findUniqueOrThrow({ where: { id: String(created.id) } })).startsAt.getTime(), moved.getTime());
  await athlete.reload();
  await reminder.getByText(appointmentLabel(moved), { exact: true }).waitFor();
  assert.equal(await reminder.getByText("Within 24 hours", { exact: true }).count(), 0);
  assert.equal(await reminder.getByText(appointmentLabel(startAt), { exact: true }).count(), 0);
  await coach.goto(origin + "/calendar?week=" + movedStart.slice(0, 10));
  const cancelResponse = coach.waitForResponse((res: BrowserResponse) => res.url() === origin + "/api/calendar/" + created.id && res.request().method() === "PATCH");
  await coach.locator("article").filter({ hasText: "QA appointment" }).first().getByRole("button", { name: "Cancel", exact: true }).click();
  await checked(await cancelResponse, 200);
  await athlete.reload();
  assert.equal(await athlete.getByText("QA appointment", { exact: true }).count(), 0);
  pass("authorized coach publishes/assigns program and schedules via calendar UI; organization timezone, conflict, privacy, reschedule and cancellation verified");

  await athlete.goto(origin + "/workouts/" + template.id + "?week=1&mode=log");
  await athlete.getByText("QA movement", { exact: true }).first().waitFor();
  assert.equal(await athlete.getByRole("button", { name: "Swap exercise", exact: true }).count(), 0);
  await athlete.getByRole("button", { name: "Mark set 1 complete", exact: true }).click();
  await athlete.getByRole("button", { name: "Minimize rest timer" }).click();
  const progressSave = athlete.waitForResponse((res: BrowserResponse) => res.url() === origin + "/api/workouts/log" && res.request().method() === "POST");
  await athlete.getByRole("button", { name: "Save", exact: true }).click();
  const progress = await checked(await progressSave, 200);
  const partial = await prisma.workoutSession.findUniqueOrThrow({ where: { id: String(progress.id) } });
  assert.equal(partial.status, "IN_PROGRESS");
  await athlete.goto(origin + "/dashboard");
  await athlete.goto(origin + "/workouts/" + template.id + "?week=1");
  await athlete.getByRole("button", { name: "Resume Workout", exact: true }).click();
  await athlete.getByRole("button", { name: "Mark set 1 incomplete", exact: true }).waitFor();
  pass("athlete saves progress, leaves the workout, and resumes with the persisted completed set");
  await athlete.getByRole("button", { name: "Finish Workout", exact: true }).click();
  const finish = athlete.getByRole("dialog", { name: "Finish workout" });
  await finish.getByText(/Optional pain and notes are off/).waitFor();
  const saved = athlete.waitForResponse((res: BrowserResponse) => res.url() === origin + "/api/workouts/log" && res.request().method() === "POST");
  await finish.getByRole("button", { name: "Complete & Save Workout" }).click();
  const workout = await checked(await saved, 200);
  const row = await prisma.workoutSession.findUniqueOrThrow({ where: { id: String(workout.id) }, include: { results: true } });
  assert.equal(row.status, "COMPLETED"); assert.equal(row.painLevel, null); assert.equal(row.notes, null); assert.equal(row.results[0].completed, true);
  await coach.goto(origin + "/clients/" + lead.id);
  await coach.getByText(/1 logged workout/i).waitFor();
  assert.equal((await bc.request.post(origin + "/api/workouts/log", { data: { assignmentId, templateId: template.id, weekNumber: 1, status: "COMPLETED", results: [] } })).status(), 404);
  pass("opted-out athlete sees read-only movement name and saves basic workout; coach sees it; other athlete cannot log this assignment");

  // Exercise the consent-sensitive API routes with schema-valid synthetic
  // data. Hidden controls alone cannot prove the server refuses a write.
  const prefsUrl = origin + "/api/privacy/preferences";
  const checkinUrl = origin + "/api/check-ins";
  const historyUrl = checkinUrl + "?clientId=" + encodeURIComponent(lead.id);
  const wellness = {
    clientId: lead.id, weekly: {
      weekOf: today, averageWeight: 150, weekReflection: "Synthetic baseline",
      trainingWins: "Fixture", lifeWins: "Fixture", habitsSupported: "Fixture",
      habitsSuppressed: "Fixture", painLevel: 1, painReflection: "Fixture only",
      hungerLevel: 3, waterOunces: 70, totalSleepHours: 52, selfImage: "Fixture",
      internalDialogue: "Fixture", directionReflection: "Fixture",
    },
  };
  const bodyMetrics = {
    weightLb: 150, heightIn: 65, age: 30, sex: "MALE", activityLevel: "LIGHT",
    goal: "MAINTENANCE", trainingDaysPerWeek: 3, coachOverride: false,
    schedule: [], notes: "Synthetic body metrics",
  };
  const metricsUrl = origin + "/api/nutrition/" + lead.id;
  const guest = await browser.newContext();
  try {
    assert.equal((await guest.request.put(prefsUrl, { data: { enabled: true } })).status(), 401);
    assert.equal((await guest.request.post(checkinUrl, { data: wellness })).status(), 401);
  } finally { await guest.close(); }
  assert.equal((await cp.request.put(prefsUrl, { data: { enabled: true } })).status(), 403);
  assert.equal((await ac.request.put(prefsUrl, { data: { enabled: true }, headers: { origin: "https://example.test", "sec-fetch-site": "cross-site" } })).status(), 403);
  assert.equal((await ac.request.put(prefsUrl, { data: { enabled: true } })).status(), 403);
  assert.equal((await ac.request.put(prefsUrl, { data: { enabled: true }, headers: { origin, "sec-fetch-site": "same-site" } })).status(), 403);
  assert.equal((await ac.request.put(prefsUrl, { data: { enabled: true, clientId: uninvited.id },
    headers: { origin, "sec-fetch-site": "same-origin" } })).status(), 400);
  assert.equal((await ac.request.put(prefsUrl, { data: '{"enabled":true}',
    headers: { origin, "sec-fetch-site": "same-origin", "content-type": "application/json-invalid" } })).status(), 415);
  assert.equal(await prisma.auditEvent.count({ where: { entityType: "Client", entityId: lead.id,
    action: "privacy.optional_coaching_data.enabled" } }), 0);
  assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: uninvited.id } })).optionalCoachingDataOptInAt, null);

  assert.equal((await ac.request.post(checkinUrl, { data: wellness })).status(), 403);
  assert.equal((await cp.request.post(checkinUrl, { data: wellness })).status(), 403);
  assert.equal((await cp.request.put(metricsUrl, { data: bodyMetrics })).status(), 403);
  assert.equal((await oc.request.put(metricsUrl, { data: bodyMetrics })).status(), 404);
  assert.equal(await prisma.checkIn.count({ where: { clientId: lead.id } }), 0);
  assert.equal(await prisma.nutritionPlan.count({ where: { clientId: lead.id } }), 0);
  assert.equal(await prisma.nutritionPlanHistory.count({ where: { clientId: lead.id } }), 0);
  assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: lead.id } })).optionalCoachingDataOptInAt, null);
  pass("optional weekly wellness and nutrition body metrics are blocked by default; coach, missing-origin, non-same-origin and mis-scoped consent writes fail closed");

  await prisma.nutritionPlan.create({ data: { clientId: lead.id, proteinGrams: 140 } });
  const nutrition = origin + "/coaching?section=nutrition";
  await athlete.goto(nutrition);
  await athlete.getByText(/Optional daily logging is off/).waitFor();
  assert.equal(await athlete.getByLabel("Actual (g)", { exact: true }).count(), 0);
  const actual = { dayKey: today, itemKey: "metric:proteinGrams", status: "COMPLETED", actual: "139", expectedTarget: "140 g", expectedTitle: "Protein", expectedAssignmentId: assignmentId };
  assert.equal((await ac.request.post(origin + "/api/daily-coaching", { data: actual })).status(), 403);
  await athlete.goto(origin + "/profile");
  const privacy = athlete.getByRole("switch", { name: "Optional coaching data" });
  assert.equal(await privacy.getAttribute("aria-checked"), "false");
  await privacy.click();
  await athlete.getByText("Optional coaching data is on.", { exact: true }).waitFor();
  const firstCheckin = await checked(await ac.request.post(checkinUrl, { data: wellness }), 201);
  const recorded = firstCheckin.record as { id: string };
  assert.equal((await bc.request.get(historyUrl)).status(), 404);
  assert.equal((await oc.request.get(historyUrl)).status(), 404);
  assert.equal((await cp.request.get(historyUrl)).status(), 200);
  await athlete.goto(nutrition);
  await athlete.getByLabel("Actual (g)", { exact: true }).fill("139");
  await athlete.getByRole("button", { name: "Log amount", exact: true }).click();
  await athlete.getByText("Saved amount: 139 g", { exact: true }).waitFor();
  await athlete.goto(origin + "/profile");
  assert.equal(await privacy.getAttribute("aria-checked"), "true");
  await privacy.click();
  await athlete.getByText("Optional coaching data is off.", { exact: true }).waitFor();
  await athlete.goto(nutrition);
  await athlete.getByText(/Optional daily logging is off/).waitFor();
  assert.equal((await ac.request.post(origin + "/api/daily-coaching", { data: actual })).status(), 403);
  assert.equal(await prisma.dailyCoachingLog.count({ where: { clientId: lead.id } }), 1);
  const afterRevocation = { ...wellness, weekly: { ...wellness.weekly, weekReflection: "Synthetic blocked overwrite" } };
  assert.equal((await ac.request.post(checkinUrl, { data: afterRevocation })).status(), 403);
  assert.equal((await cp.request.put(metricsUrl, { data: bodyMetrics })).status(), 403);
  assert.equal(await prisma.checkIn.count({ where: { clientId: lead.id } }), 1);
  assert.equal((await prisma.checkIn.findUniqueOrThrow({ where: { id: recorded.id } })).weekReflection, wellness.weekly.weekReflection);
  assert.equal(await prisma.nutritionPlanHistory.count({ where: { clientId: lead.id } }), 0);
  assert.equal((await ac.request.get(historyUrl)).status(), 200);
  pass("consent gates UI and server; opted-in nutrition saves; revocation stops new writes and preserves history");
  for (const [page, role, accountId] of [[coach, "coach", owner.id], [athlete, "athlete", user.id]] as const) {
    await page.goto(origin + "/dashboard");
    const guide = page.getByRole("dialog");
    if (await guide.isVisible()) await guide.getByRole("button", { name: "Skip guide" }).click();
    const restart = page.getByRole("button", { name: `Restart ${role} guide` });
    await restart.click();
    await guide.getByText(/guide · 1 of 3/i).waitFor();
    await guide.getByRole("button", { name: "Next", exact: true }).click();
    await guide.getByRole("button", { name: "Next", exact: true }).click();
    await guide.getByRole("button", { name: "Done", exact: true }).click();
    await guide.waitFor({ state: "hidden" });
    const key = `trainer-workspace-guide-v2:${accountId}:${role}`;
    await page.waitForFunction((k: string) => localStorage.getItem(k) === "yes", key);
    await page.reload();
    await restart.waitFor();
    assert.equal(await guide.isVisible(), false);
    await restart.click();
    await guide.getByText(/guide · 1 of 3/i).waitFor();
    // The native dialog queues its close event; hidden does not mean onClose has saved.
    await page.evaluate((k: string) => localStorage.removeItem(k), key);
    await guide.getByRole("button", { name: "Skip guide" }).click();
    await page.waitForFunction((k: string) => localStorage.getItem(k) === "yes", key);
    // Simulate a new account on the same browser with another account already completed.
    await page.evaluate((k: string) => { localStorage.removeItem(k); localStorage.setItem(k.replace(/v2:[^:]+:/, "v2:other-fixture:"), "yes"); }, key);
    await page.reload();
    await guide.getByText(/guide · 1 of 3/i).waitFor();
    await guide.getByRole("button", { name: "Skip guide" }).click();
  }
  pass("coach and athlete Help finishes and restarts in mobile Chromium");

  // Exercise independent OWNER recovery last: it intentionally revokes cp.
  const authPin = createHash("sha256").update("qa").update("\0").update("trainer_walk").digest("hex");
  const ownerPassword = "synthetic-only-owner-replacement-42";
  const recover = (orgId: string, accountId: string, databasePin = authPin, value = ownerPassword) =>
    execFileSync(process.execPath, ["--import", "tsx", "scripts/recover-owner-password.ts", orgId, accountId, databasePin],
      { input: value + "\n", encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  assert.throws(() => recover(org.id, owner.id, "0".repeat(64)));
  assert.throws(() => recover(org.id, outsider.id));
  assert.throws(() => recover(org.id, otherAthlete.id));
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).authVersion, owner.authVersion);
  // Even a real, synthetic athlete-reset token cannot change an OWNER.
  const athleteReset = "X".repeat(43);
  await prisma.clientAccessToken.create({ data: { email: owner.email, purpose: "RESET",
    tokenHash: createHash("sha256").update(athleteReset).digest("hex"), expiresAt: new Date(Date.now() + 60000) } });
  assert.equal((await cp.request.post(origin + "/api/client-access/complete", { data: {
    token: athleteReset, purpose: "RESET", password: ownerPassword } })).status(), 409);
  recover(org.id, owner.id);
  const rotated = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
  assert.equal(rotated.authVersion, owner.authVersion + 1);
  assert.equal(await prisma.auditEvent.count({ where: { organizationId: org.id, actorId: null,
    entityId: owner.id, action: "owner.password.operator_reset" } }), 1);
  const invalidated = await cp.request.get(origin + "/api/auth/session");
  assert.equal(Boolean((await invalidated.json()).user), false);
  const old = await browser.newContext();
  try {
    const csrf = await checked(await old.request.get(origin + "/api/auth/csrf"), 200);
    await old.request.post(origin + "/api/auth/callback/credentials", { form: {
      csrfToken: String(csrf.csrfToken), email: owner.email, password, portal: "trainer", json: "true" } });
    assert.equal(Boolean((await old.request.get(origin + "/api/auth/session").then((r: Response) => r.json())).user), false);
  } finally { await old.close(); }
  const restored = await browser.newContext();
  try { await login(restored, owner.email, "trainer", ownerPassword); }
  finally { await restored.close(); }
  assert.throws(() => recover(org.id, owner.id));
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: outsider.id } })).passwordHash, passwordHash);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: otherAthlete.id } })).passwordHash, passwordHash);
  pass("owner recovery uses independent exact DB/org/account pins, preserves other users, revokes session, rejects old login and accepts new login");

  // Exercise the ordinary athlete reset page with a locally seeded token.
  // This is a fixture-only replacement for mail delivery; never send a message.
  const resetBefore = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const expiryToken = "E".repeat(43);
  const resetToken = "R".repeat(43);
  const replacementPassword = "synthetic-athlete-reset-only-42";
  const tokenDigest = (value: string) => createHash("sha256").update(value).digest("hex");
  const resetKey = { email_purpose: { email: athleteEmail, purpose: "RESET" as const } };
  await prisma.clientAccessToken.create({ data: {
    email: athleteEmail, purpose: "RESET", tokenHash: tokenDigest(expiryToken),
    expiresAt: new Date(Date.now() - 60_000),
  } });
  const expired: Response = await ac.request.post(origin + "/api/client-access/complete", { data: {
    token: expiryToken, purpose: "RESET", password: replacementPassword,
  } });
  assert.equal(expired.status(), 400);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).authVersion, resetBefore.authVersion);
  await prisma.clientAccessToken.update({ where: resetKey, data: {
    tokenHash: tokenDigest(resetToken), expiresAt: new Date(Date.now() + 60_000),
  } });

  const recovery = await browser.newContext({ ...phone });
  try {
    const resetPage = await recovery.newPage();
    const link = new URL(origin + "/client/reset");
    link.hash = new URLSearchParams({ token: resetToken }).toString();
    const nav: { url(): string } | null = await resetPage.goto(link.toString());
    assert(nav);
    assert.equal(new URL(nav.url()).search, "");
    await resetPage.waitForURL(origin + "/client/reset");
    await resetPage.getByRole("heading", { name: "Choose a new password" }).waitFor();
    await resetPage.getByLabel("Password", { exact: true }).fill(replacementPassword);
    await resetPage.getByLabel("Confirm password", { exact: true }).fill(replacementPassword);
    await resetPage.getByRole("button", { name: "Update password" }).click();
    await resetPage.getByText("Your password has been updated.", { exact: true }).waitFor();
    assert.equal(await prisma.clientAccessToken.findUnique({ where: resetKey }), null);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).authVersion, resetBefore.authVersion + 1);
    assert.equal(Boolean((await ac.request.get(origin + "/api/auth/session").then((r: Response) => r.json())).user), false);
    const replay: Response = await recovery.request.post(origin + "/api/client-access/complete", { data: {
      token: resetToken, purpose: "RESET", password: "synthetic-replay-attempt-42",
    } });
    assert.equal(replay.status(), 400);

    const oldCsrf = await checked(await recovery.request.get(origin + "/api/auth/csrf"), 200);
    await recovery.request.post(origin + "/api/auth/callback/credentials", { form: {
      csrfToken: String(oldCsrf.csrfToken), email: athleteEmail, password, portal: "client", json: "true",
    } });
    assert.equal(Boolean((await recovery.request.get(origin + "/api/auth/session").then((r: Response) => r.json())).user), false);
    await resetPage.getByRole("status").getByRole("link", { name: "Sign in", exact: true }).click();
    await resetPage.getByLabel("Email", { exact: true }).fill(athleteEmail);
    await resetPage.getByLabel("Password", { exact: true }).fill(replacementPassword);
    await resetPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await resetPage.waitForURL("**/dashboard");
    const resetSession = await checked(await recovery.request.get(origin + "/api/auth/session"), 200);
    assert.equal((resetSession.user as { email: string; role: string }).email, athleteEmail);
    assert.equal((resetSession.user as { role: string }).role, "CLIENT");
  } finally { await recovery.close(); }
  const coachAfterAthleteReset = await browser.newContext();
  try { await login(coachAfterAthleteReset, owner.email, "trainer", ownerPassword); }
  finally { await coachAfterAthleteReset.close(); }
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: otherAthlete.id } })).passwordHash, passwordHash);
  pass("athlete password reset works through the real browser form; old credentials/session and expired/reused tokens fail; coach and other athlete stay separate");

  }
} finally {
  await browser.close();
  await prisma.$disconnect();
}
