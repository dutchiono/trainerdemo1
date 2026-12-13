import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { hash } from "bcryptjs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const dsn = "postgresql://qa:qa@127.0.0.1:55462/trainer_calendar";
const origin = "http://127.0.0.1:3122";
assert.equal(process.env.DATABASE_URL, dsn, "Disposable PostgreSQL only");
assert.equal(process.env.NEXTAUTH_URL, origin, "Loopback app only");
for (const name of ["STRIPE_SECRET_KEY", "RESEND_API_KEY", "SMTP_HOST", "GOOGLE_SERVICE_ACCOUNT_JSON"]) {
  assert(!process.env[name], "External integration must be disabled: " + name);
}
const pool = new Pool({ connectionString: dsn });
const prisma = new PrismaClient({ adapter: new PrismaPg(dsn) });
const password = "synthetic-calendar-test";
const timezone = "America/New_York";
const pass = (s: string) => console.log("PASS " + s);
type Booking = { title: string; clientId: string; trainerId: string; type: "SESSION"; start: string; end: string };

function sessionClient() {
  const cookies = new Map<string, string>();
  return async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookies.size > 0) headers.set("cookie", [...cookies.entries()].map(([name, value]) => name + "=" + value).join("; "));
    const response = await fetch(origin + path, { ...init, headers, redirect: "manual" });
    for (const cookie of response.headers.getSetCookie()) {
      const field = cookie.split(";", 1)[0];
      const i = field.indexOf("=");
      if (i >= 0) cookies.set(field.slice(0, i), field.slice(i + 1));
    }
    return response;
  };
}
type Session = ReturnType<typeof sessionClient>;

async function login(session: Session, email: string, portal: "trainer" | "client") {
  const { csrfToken } = await (await session("/api/auth/csrf")).json();
  await session("/api/auth/callback/credentials", {
    method: "POST", body: new URLSearchParams({ email, password, portal, csrfToken, callbackUrl: origin + "/dashboard", json: "true" }),
  });
  assert.equal((await (await session("/api/auth/session")).json()).user?.email, email);
}
function write(session: Session, method: "POST" | "PATCH", payload: unknown, id?: string) {
  return session("/api/calendar" + (id ? "/" + id : ""), {
    method, body: JSON.stringify(payload), headers: { "Content-Type": "application/json" },
  });
}
async function expectStatus<T>(res: Response, status: number): Promise<T> {
  const content = await res.text();
  assert.equal(res.status, status, content);
  return JSON.parse(content) as T;
}
function slot(day: string, start = "09:00", end = "10:00") {
  return { start: day + "T" + start, end: day + "T" + end };
}

// Hold the same real PostgreSQL lock until both HTTP handlers are waiting.
// Exactly two queued writers makes this a deterministic race, not ping timing.
async function race(orgId: string, first: () => Promise<Response>, second: () => Promise<Response>, whileWaiting?: () => Promise<void>) {
  const blocker = await pool.connect();
  let pending: Promise<PromiseSettledResult<Response>[]> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0::bigint))", ["trainer:calendar:v1:" + orgId]);
    pending = Promise.allSettled([first(), second()]);
    const until = Date.now() + 8000;
    let waiting = 0;
    do {
      waiting = Number((await pool.query("SELECT count(*) AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())")).rows[0].waiting);
      if (waiting < 2) await setTimeout(20);
    } while (waiting < 2 && Date.now() < until);
    assert.equal(waiting, 2, "Both route handlers must actually contend before release");
    if (whileWaiting) await whileWaiting();
    await blocker.query("COMMIT");
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  return (await pending!).map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}

try {
  assert.equal(await prisma.organization.count(), 0, "Fixture DB must be empty");
  const a = await prisma.organization.create({ data: { name: "Synthetic A", slug: "trainer-jon", timezone } });
  const b = await prisma.organization.create({ data: { name: "Synthetic B", slug: "synthetic-other", timezone } });
  const passwordHash = await hash(password, 8);
  const owner = (organizationId: string, name: string, role: "OWNER" | "CLIENT" = "OWNER") => prisma.user.create({ data: {
    organizationId, role, name, email: name + "@example.test", passwordHash,
  } });
  const coachA = await owner(a.id, "coach-a"), coachB = await owner(b.id, "coach-b");
  const userA = await owner(a.id, "athlete-a", "CLIENT");
  const athleteA = await prisma.client.create({ data: { organizationId: a.id, userId: userA.id, firstName: "Athlete", lastName: "A", status: "ACTIVE" } });
  const athleteB = await prisma.client.create({ data: { organizationId: b.id, firstName: "Athlete", lastName: "B", status: "ACTIVE" } });
  const actorA = sessionClient(), actorB = sessionClient(), athlete = sessionClient();
  await Promise.all([login(actorA, coachA.email, "trainer"), login(actorB, coachB.email, "trainer"), login(athlete, userA.email, "client")]);
  const input = (title: string, day: string, from?: string, to?: string): Booking => ({
    title, clientId: athleteA.id, trainerId: coachA.id, type: "SESSION", ...slot(day, from, to),
  });
  const create = (p: Booking) => write(actorA, "POST", p);
  const move = (id: string, p: ReturnType<typeof slot> & { allowConflict?: boolean }) => write(actorA, "PATCH", p, id);
  type EventResult = { id: string };
  const bookedAt = (day: string) => prisma.calendarEvent.count({ where: {
    organizationId: a.id, trainerId: coachA.id, status: "SCHEDULED", startsAt: new Date(day + "T14:00:00Z"),
  } });
  const day1 = "2027-01-05";
  const bothCreate = await race(a.id, () => create(input("Synthetic private A1", day1)), () => create(input("Synthetic private A2", day1)), async () => {
    await expectStatus(await write(actorB, "POST", { ...input("Other tenant booking", day1), trainerId: coachB.id, clientId: athleteB.id }), 201);
  });
  assert.deepEqual(bothCreate.map((r) => r.status).sort(), [201, 409]);
  const winner = await expectStatus<EventResult>(bothCreate.find((r) => r.status === 201)!, 201);
  const denied = await expectStatus<{ code: string; error: string }>(bothCreate.find((r) => r.status === 409)!, 409);
  assert.equal(denied.code, "SCHEDULE_CONFLICT");
  assert(!denied.error.includes("Synthetic private"));
  assert.equal(await bookedAt(day1), 1);
  assert.equal((await write(actorB, "PATCH", { ...slot(day1, "12:00", "13:00"), allowConflict: true }, winner.id)).status, 404);
  assert.equal((await write(actorB, "POST", { ...input("Wrong tenant", day1), allowConflict: true })).status, 404);
  assert([401, 403].includes((await write(athlete, "POST", { ...input("Forbidden athlete", day1), allowConflict: true })).status));
  pass("create/create one winner; another tenant proceeds while locked; outside-tenant and athlete overrides denied with no private details");

  const first = await expectStatus<EventResult>(await create(input("Move A", "2027-01-06", "11:00", "12:00")), 201);
  const second = await expectStatus<EventResult>(await create(input("Move B", "2027-01-06", "13:00", "14:00")), 201);
  const bothMove = await race(a.id, () => move(first.id, slot("2027-01-06")), () => move(second.id, slot("2027-01-06")));
  assert.deepEqual(bothMove.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await bookedAt("2027-01-06"), 1);
  const movedId = bothMove[0].status === 200 ? first.id : second.id;
  const unmodifiedId = movedId === first.id ? second.id : first.id;
  const untouched = await prisma.calendarEvent.findUniqueOrThrow({ where: { id: unmodifiedId } });
  assert.equal(untouched.startsAt.toISOString(), movedId === first.id ? "2027-01-06T18:00:00.000Z" : "2027-01-06T16:00:00.000Z");
  pass("reschedule/reschedule one winner and the other original time preserved");

  const moving = await expectStatus<EventResult>(await create(input("Move versus create", "2027-01-07", "11:00", "12:00")), 201);
  const mixed = await race(a.id, () => create(input("Create versus move", "2027-01-07")), () => move(moving.id, slot("2027-01-07")));
  assert.equal(mixed.filter((r) => r.status === 409).length, 1);
  assert.equal(mixed.filter((r) => r.ok).length, 1);
  assert.equal(await bookedAt("2027-01-07"), 1);
  pass("create/reschedule uses the same lock and leaves one booking");

  const cancelled = await expectStatus<EventResult>(await create(input("Cancelled fixture", "2027-01-08")), 201);
  assert.equal((await write(actorA, "PATCH", { status: "CANCELLED" }, cancelled.id)).status, 200);
  const reactivate = await race(a.id, () => create(input("Fresh booking", "2027-01-08")), () => write(actorA, "PATCH", { status: "SCHEDULED" }, cancelled.id));
  assert.equal(reactivate.filter((r) => r.status === 409).length, 1);
  assert.equal(reactivate.filter((r) => r.ok).length, 1);
  assert.equal(await bookedAt("2027-01-08"), 1);
  pass("reactivation also checks overlap under the lock");

  const manual = await expectStatus<EventResult>(await write(actorA, "POST", { ...input("Authorized override", day1), allowConflict: true }), 201);
  assert.equal(await bookedAt(day1), 2);
  assert.equal(await prisma.auditEvent.count({ where: { organizationId: a.id, actorId: coachA.id, entityId: manual.id, action: "calendar.overlap.allowed" } }), 1);
  assert.equal((await create(input("Override must not persist", day1))).status, 409);
  assert.equal((await move(unmodifiedId, { ...slot(day1), allowConflict: true })).status, 200);
  assert.equal(await prisma.auditEvent.count({ where: { organizationId: a.id, actorId: coachA.id, entityId: unmodifiedId, action: "calendar.overlap.allowed" } }), 1);
  pass("explicit authorized create/reschedule override remains per-request and auditable; later writes are still blocked by default");
} finally {
  await prisma.$disconnect();
  await pool.end();
}
