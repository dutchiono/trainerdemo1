import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const dsn = "postgresql://qa:qa@127.0.0.1:55461/trainer_device";
const origin = "https://localhost:3443";
assert.equal(process.env.DATABASE_URL, dsn, "Only the disposable database may be used");
assert.equal(process.env.NEXTAUTH_URL, origin, "Only the ephemeral TLS proxy may be used");
for (const name of ["STRIPE_SECRET_KEY", "RESEND_API_KEY", "SMTP_HOST", "GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SERVICE_ACCOUNT_JSON_BASE64"]) {
  assert(!process.env[name], "A live service credential must not be set: " + name);
}
const engine = process.env.DEVICE_SMOKE_ENGINE;
assert(engine === "chromium" || engine === "webkit");
const expectedFallback = process.env.DEVICE_EXPECT_OFFLINE_FALLBACK === "yes";
const require = createRequire(import.meta.url);
const pw = require("playwright");
const tlsOptions = { key: readFileSync(process.env.DEVICE_SMOKE_TLS_KEY!), cert: readFileSync(process.env.DEVICE_SMOKE_TLS_CERT!) };
let originOffline = false;
const proxy = https.createServer(tlsOptions, (req, res) => {
  if (originOffline) { req.socket.destroy(); return; }
  const upstream = http.request({
    hostname: "127.0.0.1", port: 3121, path: req.url, method: req.method,
    headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": "localhost:3443" },
  }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(upstream);
});
await new Promise<void>((resolve, reject) => {
  proxy.once("error", reject);
  proxy.listen(3443, "127.0.0.1", () => resolve());
});
const browser = await pw[engine].launch();
const prisma = new PrismaClient({ adapter: new PrismaPg(dsn) });
const zone = "America/New_York";
const password = "synthetic-fixture-only-device";
type BrowserResponse = { status(): number; text(): Promise<string>; json(): Promise<unknown> };
const pass = (name: string) => console.log("PASS " + engine + " " + name);
const wall = (date: Date) => new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(date).replace(" ", "T");
async function body(response: BrowserResponse, status: number) {
  assert.equal(response.status(), status, await response.text());
  return response.json();
}

try {
  assert.equal(await prisma.organization.count(), 0, "Fixture must start with an empty database");
  const org = await prisma.organization.create({ data: { name: "Synthetic Device QA", slug: "trainer-jon", timezone: zone } });
  const passwordHash = await hash(password, 8);
  const coach = await prisma.user.create({ data: { organizationId: org.id, email: "coach@example.test", name: "Coach Fixture", role: "OWNER", passwordHash } });
  const athlete = await prisma.user.create({ data: { organizationId: org.id, email: "athlete@example.test", name: "Athlete Fixture", role: "CLIENT", passwordHash } });
  const client = await prisma.client.create({ data: { organizationId: org.id, userId: athlete.id, firstName: "Athlete", lastName: "Fixture", status: "ACTIVE", assignedTrainerId: coach.id } });
  const profile = engine === "webkit" ? "iPhone 13" : "Pixel 7";
  const { defaultBrowserType: _profileEngine, ...device } = pw.devices[profile];
  const ac = await browser.newContext({ ...device, serviceWorkers: "allow" });
  const cc = await browser.newContext({ timezoneId: "America/Los_Angeles", serviceWorkers: "allow" });
  console.log("Browser profile: " + profile + " (emulated, not an installed app on a physical phone)");
  const page = await ac.newPage();
  const opening = await page.goto(origin + "/open");
  assert.equal(opening?.status(), 200);
  assert.equal(await page.evaluate(() => location.protocol === "https:" && isSecureContext), true);
  assert.equal(await page.getByRole("link", { name: "Athlete access" }).count(), 1);
  assert.equal(await page.getByRole("link", { name: "Coach sign-in" }).count(), 1);
  const install = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href;
    if (!link) throw new Error("Missing manifest link");
    const manifest = await fetch(link).then((res) => res.json());
    const icons = await Promise.all(manifest.icons.map(async (icon: { src: string }) => {
      const response = await fetch(icon.src);
      return { status: response.status, type: response.headers.get("content-type") };
    }));
    return { manifest, icons, appleIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") };
  });
  assert.equal(install.manifest.id, "/client");
  assert.equal(install.manifest.start_url, "/open");
  assert.equal(install.manifest.scope, "/");
  assert.equal(install.manifest.display, "standalone");
  assert(install.manifest.icons.some((icon: { sizes: string; purpose: string }) => icon.sizes === "512x512" && icon.purpose === "maskable"));
  assert(install.manifest.icons.some((icon: { sizes: string }) => icon.sizes === "192x192"));
  assert(install.icons.every((icon: { status: number; type: string }) => icon.status === 200 && icon.type.startsWith("image/png")));
  assert.equal(install.appleIcon, "/apple-touch-icon.png");
  assert.equal((await page.evaluate(async () => (await fetch("/apple-touch-icon.png")).status)), 200);
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated", undefined, { timeout: 12000 });
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 12000 });
  pass("TLS secure context opens correct roles; manifest/icons and active controlling worker");

  const athleteAccess = await ac.newPage();
  await athleteAccess.goto(origin + "/client/login");
  await athleteAccess.getByLabel("Email", { exact: true }).fill(athlete.email);
  await athleteAccess.locator('input[name="password"]').fill(password);
  await athleteAccess.getByRole("button", { name: "Sign in", exact: true }).click();
  await athleteAccess.waitForURL("**/dashboard");
  const athleteGuide = athleteAccess.getByRole("dialog", { name: "Start with Today" });
  await athleteGuide.waitFor();
  await athleteGuide.getByRole("button", { name: "Skip guide" }).click();
  await athleteAccess.reload();
  await athleteAccess.getByRole("button", { name: "Restart athlete guide" }).click();
  await athleteGuide.getByRole("button", { name: "Next" }).click();
  const step2 = athleteAccess.getByRole("dialog", { name: "Find your training" });
  await step2.waitFor();
  await step2.getByRole("button", { name: "Back" }).click();
  await athleteGuide.getByRole("button", { name: "Skip guide" }).click();
  await athleteAccess.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Restart athlete guide");

  const coachPage = await cc.newPage();
  await coachPage.goto(origin + "/login");
  await coachPage.locator('input[name="email"]').fill(coach.email);
  await coachPage.locator('input[name="password"]').fill(password);
  await coachPage.getByRole("button", { name: "Open workspace" }).click();
  await coachPage.waitForURL("**/dashboard");
  const coachGuide = coachPage.getByRole("dialog", { name: "Build a workout template" });
  await coachGuide.getByRole("button", { name: "Skip guide" }).click();
  await coachPage.getByRole("button", { name: "Restart coach guide" }).click();
  await coachGuide.getByRole("button", { name: "Next" }).click();
  await coachPage.getByRole("dialog", { name: "Assign and personalize" }).getByRole("button", { name: "Skip guide" }).click();
  pass("athlete and coach tutorial first-run/restart, navigation and athlete focus restoration");

  const baselinePermission = await athleteAccess.evaluate(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const notificationRequests: string[] = [];
  athleteAccess.on("request", (req: { url(): string }) => {
    const url = new URL(req.url());
    if (/notify|notification|push|mail/.test(url.pathname) || /resend|sendgrid|mailgun/.test(url.hostname)) notificationRequests.push(url.pathname);
  });
  const createAppointment = async (title: string, hours: number) => {
    const instant = new Date(Math.floor(Date.now() / 60000) * 60000 + hours * 3600000);
    const payload = { title, clientId: client.id, trainerId: coach.id, type: "SESSION", start: wall(instant), end: wall(new Date(instant.getTime() + 35 * 60000)) };
    const event = await body(await cc.request.post(origin + "/api/calendar", { data: payload }), 201) as { id: string; startsAt: string };
    assert.equal(new Date(event.startsAt).getTime(), instant.getTime());
    return event;
  };
  const near = await createAppointment("Synthetic imminent appointment", 3);
  const far = await createAppointment("Synthetic later appointment", 28);
  await athleteAccess.reload();
  const nearItem = athleteAccess.getByText("Synthetic imminent appointment", { exact: true }).locator("xpath=ancestor::li[1]");
  const farItem = athleteAccess.getByText("Synthetic later appointment", { exact: true }).locator("xpath=ancestor::li[1]");
  await nearItem.getByText("Within 24 hours", { exact: true }).waitFor();
  await farItem.waitFor();
  assert.equal(await farItem.getByText("Within 24 hours", { exact: true }).count(), 0);
  const moved = new Date(Date.now() + 30 * 3600000);
  await body(await cc.request.patch(origin + "/api/calendar/" + near.id, { data: { start: wall(moved), end: wall(new Date(moved.getTime() + 35 * 60000)) } }), 200);
  await athleteAccess.reload();
  await nearItem.waitFor();
  assert.equal(await nearItem.getByText("Within 24 hours", { exact: true }).count(), 0);
  for (const event of [near, far]) await body(await cc.request.patch(origin + "/api/calendar/" + event.id, { data: { status: "CANCELLED" } }), 200);
  await athleteAccess.reload();
  assert.equal(await athleteAccess.getByText("Synthetic imminent appointment", { exact: true }).count(), 0);
  assert.equal(await athleteAccess.getByText("Within 24 hours", { exact: true }).count(), 0);
  assert.deepEqual(notificationRequests, []);
  assert.equal(await athleteAccess.evaluate(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission), baselinePermission);
  assert.equal(await athleteAccess.evaluate(async () => Boolean(await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription())), false);
  pass("real appointment API and athlete reminder near/far threshold, reschedule and cancellation; no notification requests, changed permission, or push subscription");

  const cachedPaths: string[] = await athleteAccess.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("jmdelo-shell-"));
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)))).flat();
  });
  assert(cachedPaths.includes("/icon.svg"));
  assert(cachedPaths.every((path) => path === "/icon.svg" || path === "/offline.html" || path.startsWith("/_next/static/")));
  // In Chromium, page-level offline emulation need not cut off a worker's fetch.
  // Stop this fixture's own loopback origin too so both browser engines see a real failed socket.
  originOffline = true;
  await ac.setOffline(true);
  const unauthenticatedJson = await athleteAccess.evaluate(async () => fetch("/api/auth/session?offline-probe=1").then((response) => ({ status: response.status, type: response.headers.get("content-type") })).catch(() => null));
  assert.equal(unauthenticatedJson, null, "Private API must fail offline, not return an HTML fallback or cached response");
  const offline = await athleteAccess.goto(origin + "/dashboard?device-smoke-offline=1", { waitUntil: "domcontentloaded", timeout: 12000 }).catch(() => null);
  const fallback = await athleteAccess.getByRole("heading", { name: "You’re offline", exact: true }).count();
  if (expectedFallback) {
    assert.equal(offline?.status(), 503);
    assert.equal(offline?.headers()["x-trainer-offline"], "1");
    assert.equal(fallback, 1);
    assert.equal(await athleteAccess.getByText("Athlete Fixture", { exact: true }).count(), 0);
    originOffline = false;
    await ac.setOffline(false);
    await athleteAccess.getByRole("link", { name: "Try again", exact: true }).click();
    await athleteAccess.waitForURL("**/dashboard");
    pass("offline document shows public 503 fallback; API and customer data not cached; retry restores online entry");
  } else {
    assert.equal(fallback, 0);
    assert.equal(offline, null, "Current pilot has no offline document fallback, and private dashboard must not be cached");
    console.log("KNOWN GAP " + engine + " offline navigation fails instead of showing a public fallback");
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
  proxy.close();
}
