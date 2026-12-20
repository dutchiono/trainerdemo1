import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createHash } from "node:crypto";
import { chromium, webkit } from "playwright";

const dsn = "postgresql://qa:qa@127.0.0.1:55461/trainer_walk";
const origin = "http://127.0.0.1:3122";
assert.equal(process.env.DATABASE_URL, dsn, "Only disposable fixture data is allowed");
assert.equal(process.env.TRAINER_SIGNUP_MODE, "invite-only", "Run after the ordinary pilot walkthrough");
for (const key of ["RESEND_API_KEY", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "GOOGLE_SERVICE_ACCOUNT_JSON", "STRIPE_SECRET_KEY"]) assert(!process.env[key], "External integrations must be disabled");
const prisma = new PrismaClient({ adapter: new PrismaPg(dsn) });
const organization = await prisma.organization.findUniqueOrThrow({ where: { slug: "trainer-jon" } });
const other = await prisma.organization.findUniqueOrThrow({ where: { slug: "synthetic-other" } });
const deliveries = [];
const sockets = new Set();
const smtp = net.createServer(socket => {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
  socket.setEncoding("utf8");
  socket.write("220 disposable.example.test SMTP\r\n");
  let remaining = "", body = null, to = "";
  socket.on("data", chunk => {
    remaining += chunk;
    for (let at; (at = remaining.indexOf("\r\n")) >= 0;) {
      const line = remaining.slice(0, at);
      remaining = remaining.slice(at + 2);
      if (body !== null) {
        if (line !== ".") { body += line + "\r\n"; continue; }
        deliveries.push({ to, raw: body });
        body = null;
        socket.write("250 delivery recorded locally\r\n");
      } else if (/^EHLO /i.test(line)) socket.write("250-disposable.example.test\r\n250 AUTH PLAIN\r\n");
      else if (/^AUTH PLAIN /i.test(line)) socket.write("235 synthetic auth accepted\r\n");
      else if (/^MAIL FROM:/i.test(line)) socket.write("250 synthetic sender accepted\r\n");
      else if (/^RCPT TO:/i.test(line)) {
        to = line.match(/<([^>]+)>/)?.[1] ?? "";
        socket.write(/^[a-z0-9-]+@example\.test$/.test(to) ? "250 synthetic recipient accepted\r\n" : "550 only fixture recipients allowed\r\n");
      } else if (line === "DATA") { body = ""; socket.write("354 end with dot\r\n"); }
      else if (line === "QUIT") socket.end("221 bye\r\n");
      else socket.write("250 OK\r\n");
    }
  });
});
smtp.listen(0, "127.0.0.1");
await once(smtp, "listening");
const resendDeliveries = [];
const resend = http.createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/emails" || request.headers.authorization !== "Bearer fixture-only") {
    response.writeHead(400).end();
    return;
  }
  let body = "";
  for await (const chunk of request) body += chunk;
  resendDeliveries.push(JSON.parse(body));
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: "synthetic" }));
});
resend.listen(0, "127.0.0.1");
await once(resend, "listening");
const engine = process.env.TRAINER_TEST_BROWSER === "webkit" ? webkit : chromium;
let app, browser;
const endpoint = origin + "/api/client-access/public-signup";
const dispatch = (data, at = origin, via = endpoint) => fetch(via, {
  method: "POST", headers: { origin: at, "content-type": "application/json" }, body: JSON.stringify(data),
});
const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function start(withMailer) {
  const args = [];
  let mail = {};
  if (withMailer === "smtp") {
    mail = { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtp.address().port),
      SMTP_USER: "ci@example.test", SMTP_PASS: "fixture-only", RESEND_FROM_EMAIL: "ci@example.test" };
  } else if (withMailer === "resend") {
    args.push("--require", fileURLToPath(new URL("./synthetic-resend-only.cjs", import.meta.url)));
    mail = { RESEND_API_KEY: "fixture-only", TRAINER_FIXTURE_RESEND_PORT: String(resend.address().port),
      MAIL_FROM: "DeLoCo Training <alerts@example.test>" };
  }
  app = spawn(process.execPath, [...args, "./node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3122"], {
    env: { ...process.env, ...mail, APP_URL: origin, NEXTAUTH_URL: origin, TRAINER_SIGNUP_MODE: "open" }, stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    if (app.exitCode !== null) throw new Error("Synthetic public signup server exited");
    try { if ((await fetch(origin + "/api/auth/providers")).ok) return; } catch {}
    await wait(200);
  }
  throw new Error("Synthetic public signup server did not start");
}
async function stop() {
  if (!app || app.exitCode !== null || app.signalCode !== null) return;
  const closed = once(app, "exit");
  app.kill("SIGTERM");
  await closed;
}
function tokenIn(link) { return new URLSearchParams(new URL(link).hash.slice(1)).get("token"); }
function mimeParts(raw) {
  const split = (value) => {
    const i = value.indexOf("\r\n\r\n");
    assert(i >= 0, "Expected MIME header and body");
    return [value.slice(0, i), value.slice(i + 4)];
  };
  const [headers, body] = split(raw);
  assert.match(headers, /multipart\/alternative/i);
  const boundary = headers.match(/boundary="?([^"\r\n;]+)"?/i)?.[1];
  assert(boundary, "Expected MIME alternative boundary");
  return Object.fromEntries(body.split("--" + boundary).slice(1, -1).map(part => {
    const [head, data] = split(part.trimStart());
    const type = head.match(/^Content-Type:\s*text\/(plain|html)/im)?.[1];
    assert(type, "Unexpected MIME part");
    const encoding = head.match(/^Content-Transfer-Encoding:\s*(\S+)/im)?.[1]?.toLowerCase();
    if (encoding === "base64") return [type, Buffer.from(data, "base64").toString("utf8")];
    if (encoding === "quoted-printable") {
      const bytes = data.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/ig, (_, x) => String.fromCharCode(parseInt(x, 16)));
      return [type, Buffer.from(bytes, "latin1").toString("utf8")];
    }
    return [type, data];
  }));
}
async function waitForMessage(messages, predicate) {
  for (let i = 0; i < 100; i++) {
    const message = messages.find(predicate);
    if (message) return message;
    await wait(100);
  }
  throw new Error("No synthetic account message arrived");
}
async function checkAccountMessage(parts, route, action, openLink = false) {
  const { plain, html } = parts;
  assert(plain && html, "Deliver both plain and HTML parts");
  assert.match(plain, /^DeLoCo Training\s/);
  assert.match(plain, /once and expires in 30 minutes/);
  const link = plain.split(/\r?\n/).find(line => line.startsWith(origin + route + "#token="));
  assert(link, "Plain text has the original browser-only token link");
  assert.equal(new URL(link).search, "");
  assert.match(tokenIn(link), /^[a-zA-Z0-9_-]{43}$/);
  assert.doesNotMatch(html, /<img\b|<script\b|<link\b/i);
  assert.match(html, /bgcolor="#A5C45E"/);
  const emailPage = await browser.newPage({ viewport: { width: 320, height: 720 } });
  await emailPage.setContent(html);
  await emailPage.getByText("DeLoCo Training", { exact: true }).first().waitFor();
  const cta = emailPage.getByRole("link", { name: action, exact: true });
  assert.equal(await cta.getAttribute("href"), link);
  assert.equal(await emailPage.getByRole("link", { name: link, exact: true }).getAttribute("href"), link);
  const box = await cta.boundingBox();
  assert(box && box.height >= 44, "CTA offers a mobile-size tap target");
  assert.equal(await emailPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (openLink) {
    await cta.click();
    await emailPage.waitForURL(url => url.origin === origin && url.pathname === route);
  } else await emailPage.close();
  return { link, page: emailPage };
}
async function signupLink(address, openLink = false) {
  const mail = await waitForMessage(deliveries, m => m.to === address);
  return checkAccountMessage(mimeParts(mail.raw), "/client/verify-signup", "Verify email", openLink);
}
try {
  await start(false);
  assert.equal((await dispatch({ action: "request", email: "blocked-mail@example.test" })).status, 503);
  const noToken = await prisma.clientAccessToken.count({ where: { email: { endsWith: ":blocked-mail@example.test" } } });
  assert.equal(noToken, 0);
  await stop();
  await start("smtp");
  const email = "open-verification@example.test";
  const payload = { firstName: "Open", lastName: "Fixture", password: "synthetic-fixture-use-only", acceptedTermsVersion: "2026-12-12" };
  assert.equal((await dispatch({ action: "request", email }, "https://untrusted.example.test")).status, 403);
  assert.equal((await dispatch({ email, ...payload }, origin, origin + "/api/client-access/register")).status, 403);
  const legacy = "L".repeat(43);
  await prisma.clientAccessToken.create({ data: { email: "legacy-public@example.test", purpose: "SIGNUP",
    tokenHash: createHash("sha256").update(legacy).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
  assert.equal((await dispatch({ token: legacy, purpose: "SIGNUP", ...payload }, origin, origin + "/api/client-access/complete")).status, 403);
  const existingAddress = "already-unclaimed@example.test";
  const existing = await prisma.client.create({ data: { organizationId: organization.id, email: existingAddress, firstName: "Existing", lastName: "Fixture", status: "LEAD" } });
  const generic = await dispatch({ action: "request", email: existingAddress });
  assert.equal(generic.status, 202);
  assert.deepEqual(await generic.json(), { ok: true });
  const staff = await dispatch({ action: "request", email: "coach@example.test" });
  assert.equal(staff.status, 202);
  assert.deepEqual(await staff.json(), { ok: true });

  browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin + "/");
  await page.getByText("Verify your email to create an athlete account. No payment is required.", { exact: true }).waitFor();
  assert.equal(await page.getByText("New athletes need the invitation code supplied by their coach.", { exact: false }).count(), 0);
  await page.getByRole("link", { name: "Create athlete account", exact: true }).click();
  await page.waitForURL("**/client/register");
  assert.equal(await page.getByLabel("Invitation code").count(), 0);
  await page.getByRole("heading", { name: "Create your account", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Send verification link", exact: true }).isVisible(), true);
  // The one primary login screen also supports inline sign-up, including a
  // non-enumerating recovery path for someone who tried signing in first.
  await page.goto(origin + "/login");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("heading", { name: "Create your account", exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/login");
  assert.equal(await page.getByLabel("Password", { exact: true }).count(), 0);
  assert.equal(await page.getByLabel("Invitation code").count(), 0);
  await page.getByRole("button", { name: "I have an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-not-an-account");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("alert").getByText("Email or password is incorrect.", { exact: true }).waitFor();
  assert.equal(await prisma.user.count({ where: { email } }), 0, "Failed login must not create an account");
  assert.equal(await page.getByRole("link", { name: "Reset password", exact: true }).getAttribute("href"), "/client/forgot");
  await page.getByRole("button", { name: "Create an account", exact: true }).press("Enter");
  assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), email, "Carry email without retyping it");
  assert.equal(new URL(page.url()).pathname, "/login");
  await page.getByRole("button", { name: "Send verification link", exact: true }).click();
  await page.getByText("Check your email.", { exact: true }).waitFor();
  const { link, page: signupPage } = await signupLink(email, true);
  assert.equal((await dispatch({ action: "request", email })).status, 202);
  assert.equal(await prisma.user.count({ where: { email } }), 0, "No user until proved email possession");
  assert.equal(await prisma.client.count({ where: { email } }), 0, "No lead until proved email possession");
  const token = tokenIn(link);
  const wrongToken = "W".repeat(43);
  await prisma.clientAccessToken.create({ data: { email: `public-signup:v1:${other.id}:wrong-tenant@example.test`,
    purpose: "SIGNUP", tokenHash: createHash("sha256").update(`public-signup:v1:${other.id}:` + wrongToken).digest("hex"),
    expiresAt: new Date(Date.now() + 60_000) } });
  assert.equal((await dispatch({ action: "complete", token: wrongToken, ...payload })).status, 409);
  assert.equal(await prisma.user.count({ where: { email: "wrong-tenant@example.test" } }), 0);
  assert.equal((await dispatch({ action: "complete", token, email: existingAddress, ...payload })).status, 400, "Caller cannot supply a different address");

  await page.close();
  const verifiedPage = signupPage;
  await verifiedPage.getByLabel("First name", { exact: true }).waitFor();
  assert.equal(new URL(verifiedPage.url()).hash, "");
  assert.equal(await verifiedPage.getByLabel("Invitation code").count(), 0);
  await verifiedPage.getByLabel("First name", { exact: true }).fill(payload.firstName);
  await verifiedPage.getByLabel("Last name", { exact: true }).fill(payload.lastName);
  await verifiedPage.getByLabel("Choose a password", { exact: true }).fill(payload.password);
  await verifiedPage.getByRole("checkbox").check();
  await verifiedPage.getByRole("button", { name: "Create account", exact: true }).click();
  await verifiedPage.waitForURL("**/onboarding");
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const lead = await prisma.client.findUniqueOrThrow({ where: { userId: user.id } });
  assert.equal(user.role, "CLIENT");
  assert.equal(user.organizationId, organization.id);
  assert.equal(lead.status, "LEAD");
  assert.equal(lead.assignedTrainerId, null);
  assert.equal(lead.optionalCoachingDataOptInAt, null);
  assert.equal((await verifiedPage.request.post(origin + "/api/clients/" + lead.id + "/activate-pilot", { data: {} })).status(), 403);
  const simResponse = await verifiedPage.request.post(origin + "/api/onboarding/billing/simulate-payment", {
    data: { clientId: lead.id, kind: "invoice", targetId: "does-not-exist" },
  });
  assert.equal(simResponse.status(), 409, "Public enrollment disables testing-only simulations");
  assert.equal(await prisma.invoice.count({ where: { clientId: lead.id } }), 0);
  assert.equal((await dispatch({ action: "complete", token, ...payload })).status, 409, "Verification link is single-use");
  assert.deepEqual(await prisma.client.findUnique({ where: { id: existing.id } }), existing, "Existing client is untouched");

  const race = "profile-created-after-email@example.test";
  assert.equal((await dispatch({ action: "request", email: race })).status, 202);
  const raceToken = tokenIn((await signupLink(race)).link);
  const raced = await prisma.client.create({ data: { organizationId: organization.id, email: race, firstName: "New", lastName: "Pre-existing", status: "LEAD" } });
  assert.equal((await dispatch({ action: "complete", token: raceToken, ...payload })).status, 409);
  assert.deepEqual(await prisma.client.findUnique({ where: { id: raced.id } }), raced);
  assert.equal(await prisma.user.count({ where: { email: race } }), 0);
  assert.equal(deliveries.filter(m => m.to === email).length, 1);
  assert(!deliveries.some(m => [existingAddress, "coach@example.test"].includes(m.to)), "Never email a new signup link to an existing address");
  const resetResponse = await dispatch({ email, purpose: "RESET" }, origin, origin + "/api/client-access/request");
  assert.equal(resetResponse.status, 200);
  const resetMail = await waitForMessage(deliveries, m => m.to === email && m.raw.includes("Reset your DeLoCo Training password"));
  const reset = await checkAccountMessage(mimeParts(resetMail.raw), "/client/reset", "Reset password", true);
  await reset.page.getByRole("heading", { name: "Choose a new password", exact: true }).waitFor();
  const newPassword = "new-fixture-password-valid";
  await reset.page.getByLabel("Password", { exact: true }).fill(newPassword);
  await reset.page.getByLabel("Confirm password", { exact: true }).fill(newPassword);
  await reset.page.getByRole("button", { name: "Update password", exact: true }).click();
  await reset.page.getByText("Your password has been updated.", { exact: true }).waitFor();
  const replay = await dispatch({ token: tokenIn(reset.link), purpose: "RESET", password: newPassword }, origin, origin + "/api/client-access/complete");
  assert(!replay.ok, "Reset link is single-use");
  await reset.page.close();

  await stop();
  await start("resend");
  const resendAddress = "resend-fixture@example.test";
  assert.equal((await dispatch({ action: "request", email: resendAddress })).status, 202);
  const envelope = await waitForMessage(resendDeliveries, m => m.to?.[0] === resendAddress);
  assert.equal(envelope.from, "DeLoCo Training <alerts@example.test>");
  assert.equal(envelope.subject, "Verify your email for DeLoCo Training");
  await checkAccountMessage({ plain: envelope.text, html: envelope.html }, "/client/verify-signup", "Verify email");
  console.log("PASS branded verification and reset over SMTP, accessible mobile CTA and same-token text fallback; Resend payload exercised with local mock");
  console.log("PASS verified public registration, same-origin, no sender fail-closed, no CRM claim, other tenant, resend cooldown, single-use, role preservation");
} finally {
  await browser?.close();
  await stop();
  for (const socket of sockets) socket.destroy();
  smtp.close();
  resend.close();
  await prisma.$disconnect();
}
