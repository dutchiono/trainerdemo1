import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

if (!["postgresql://qa:qa@127.0.0.1:55461/trainer_walk", "postgresql://qa:qa@127.0.0.1:55463/trainer_walk"]
  .includes(process.env.DATABASE_URL ?? "")) throw new Error("Requires disposable trainer_walk fixture");
// Next replaces its server-only marker with this empty implementation when
// bundling server modules. Reuse that same resolution only inside this fixture.
const load = createRequire(import.meta.url);
// The CI fixture runs on Node 22+, while the app intentionally uses Node 20 types.
type ResolveHook = (specifier: string, context: unknown,
  nextResolve: (specifier: string, context: unknown) => unknown) => unknown;
const { registerHooks } = load("node:module") as {
  registerHooks: (hooks: { resolve: ResolveHook }) => { deregister: () => void };
};
const marker = registerHooks({ resolve(specifier, context, nextResolve) {
  return specifier === "server-only"
    ? { url: pathToFileURL(load.resolve("next/dist/compiled/server-only/empty.js")).href, shortCircuit: true }
    : nextResolve(specifier, context);
} });
const { prisma } = await import("../src/lib/prisma");
const { dispatchReminderPush } = await import("../src/lib/reminder-push-dispatch");
marker.deregister();
const slug = "synthetic-reminder-push-proof";
const config = { subject: "mailto:fixture@example.test", publicKey: "unused-in-fixture", privateKey: "unused-in-fixture" };
const date = new Date("2026-12-20T23:00:00Z"); // Sunday 6 p.m. in both fixture time zones
const monday = new Date("2026-12-14T12:00:00Z");
const auth = "A".repeat(22);
const p256dh = "B" + "A".repeat(86);

try {
  assert.equal(await prisma.organization.count(), 0, "Fixture database must start without organizations");
  const organization = await prisma.organization.create({ data: { name: "Synthetic proof", slug, timezone: "America/New_York" } });
  const coach = await prisma.user.create({ data: {
    organizationId: organization.id, name: "Fixture coach", email: "coach@example.test", passwordHash: "fixture", role: "TRAINER",
  } });
  const program = await prisma.program.create({ data: {
    organizationId: organization.id, createdById: coach.id, name: "Fixture workouts and habits", status: "ACTIVE", durationWeeks: 3,
  } });
  async function athlete(name: string, active: boolean, consent: boolean, checkInDone: boolean, enrolled = true) {
    const user = await prisma.user.create({ data: {
      organizationId: organization.id, name, email: name + "@example.test", passwordHash: "fixture-never-logs-in", role: "CLIENT",
    } });
    const client = await prisma.client.create({ data: {
      organizationId: organization.id, userId: user.id, firstName: name, lastName: "fixture",
      status: active ? "ACTIVE" : "PAUSED", optionalCoachingDataOptInAt: consent ? monday : null,
    } });
    if (checkInDone) await prisma.checkIn.create({ data: { clientId: client.id, weekOf: monday } });
    if (enrolled) await prisma.reminderPushDevice.create({ data: {
      userId: user.id, endpoint: "https://fcm.googleapis.com/wp/" + name, p256dh, auth, timeZone: "America/New_York",
    } });
    return client;
  }
  await athlete("due", true, true, false);
  await athlete("expired", true, true, false);
  await athlete("done", true, true, true);
  await athlete("private", true, false, false);
  await athlete("paused", false, true, false);
  await athlete("unsubscribed", true, true, false, false);
  async function assigned(name: string, finishes: boolean) {
    const client = await athlete(name, true, true, true);
    const assignment = await prisma.programAssignment.create({ data: {
      programId: program.id, clientId: client.id, assignedById: coach.id, startsOn: monday,
    } });
    if (name.startsWith("workout")) {
      const workout = await prisma.assignedWorkoutTemplate.create({ data: {
        programAssignmentId: assignment.id, phaseName: "Fixture phase", endWeek: 3, name: "Fixture workout",
        dayLabel: "Saturday", scheduledDays: [6], sessionFocus: "Fixture",
        exercises: { create: { movement: "Fixture exercise" } },
      } });
      if (finishes) await prisma.workoutSession.create({ data: {
        programAssignmentId: assignment.id, assignedWorkoutTemplateId: workout.id, status: "COMPLETED", completedAt: monday,
      } });
    } else {
      const habit = await prisma.assignedRoutine.create({ data: {
        programAssignmentId: assignment.id, type: "HABIT", name: "Saturday", dayOffset: 5,
        items: { create: { title: "Coach's arbitrary task" } },
      }, include: { items: true } });
      if (finishes) await prisma.dailyCoachingLog.create({ data: {
        clientId: client.id, dayKey: "2026-12-19", itemKey: "routine:" + assignment.id + ":" + habit.items[0].id,
        assignmentId: assignment.id, kind: "HABIT", title: habit.items[0].title, status: "SKIPPED",
      } });
    }
  }
  await assigned("workout_due", false);
  await assigned("workout_done", true);
  await assigned("habit_due", false);
  await assigned("habit_skipped", true);
  const calls: string[] = [];
  const mockSend: NonNullable<Parameters<typeof dispatchReminderPush>[2]> = async (subscription, payload) => {
    const message = JSON.parse(String(payload ?? ""));
    assert.equal(message.type, "trainer-reminder");
    assert.match(message.deliveryId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(Object.keys(message).sort(), ["deliveryId", "reminderKind", "type"]);
    assert.ok(["program", "appointment"].includes(message.reminderKind));
    calls.push(subscription.endpoint);
    if (subscription.endpoint.endsWith("/expired")) throw { statusCode: 410 };
    if (subscription.endpoint.endsWith("/appointment_failed")) throw { statusCode: 429 };
    return { statusCode: 201, body: "", headers: {} };
  };

  // No delivery is made before or after the dispatch window.
  for (const now of ["2026-12-20T22:59:59Z", "2026-12-21T02:00:00Z"]) {
    assert.equal((await dispatchReminderPush(config, new Date(now), mockSend)).accepted, 0);
  }
  assert.equal(calls.length, 0);
  const saturday = new Date("2026-12-19T23:00:00Z");
  assert.equal((await dispatchReminderPush(config, saturday, mockSend)).accepted, 2);
  assert.deepEqual(calls.sort(), ["https://fcm.googleapis.com/wp/habit_due", "https://fcm.googleapis.com/wp/workout_due"]);
  calls.length = 0;
  const concurrent = await Promise.all(Array.from({ length: 3 }, () => dispatchReminderPush(config, date, mockSend)));
  assert.equal(concurrent.reduce((sum, run) => sum + run.accepted, 0), 1);
  assert.equal(concurrent.reduce((sum, run) => sum + run.expired, 0), 1);
  assert.deepEqual(calls.sort(), ["https://fcm.googleapis.com/wp/due", "https://fcm.googleapis.com/wp/expired"]);
  assert.equal(await prisma.reminderPushDevice.count({ where: { endpoint: { endsWith: "/expired" } } }), 0);
  assert.equal((await dispatchReminderPush(config, date, mockSend)).accepted, 0);
  assert.equal(calls.length, 2);
  const programRows = await prisma.reminderDelivery.findMany({ where: { organizationId: organization.id, kind: "PROGRAM" }, orderBy: { createdAt: "asc" } });
  assert.equal(programRows.filter(({ status }) => status === "ACCEPTED").length, 3);
  assert.equal(programRows.filter(({ status, acceptedAt }) => status === "EXPIRED" && acceptedAt === null).length, 1);
  assert.ok(programRows.every(({ targets }) => Array.isArray(targets) && targets.length === 1));
  assert.deepEqual(new Set(programRows.flatMap(({ targets }) => Array.isArray(targets) ? targets.map((t) => (t as { kind: string }).kind) : [])),
    new Set(["WORKOUT", "HABIT", "CHECK_IN"]));

  const initial = new Date("2026-12-21T15:00:00Z");
  const start = new Date("2026-12-21T15:24:00Z");
  const end = new Date("2026-12-21T15:54:00Z");
  const appointment = await athlete("appointment_due", true, false, true);
  const failed = await athlete("appointment_failed", true, false, true);
  const canceled = await athlete("appointment_canceled", true, false, true);
  const missed = await athlete("appointment_missed", true, false, true);
  const afterStart = await athlete("appointment_started", true, false, true);
  async function event(clientId: string, status: "SCHEDULED" | "CANCELLED" | "NO_SHOW", startsAt = start) {
    return prisma.calendarEvent.create({ data: { organizationId: organization.id, clientId,
      createdById: coach.id, title: "Synthetic title is not in payload", status, startsAt, endsAt: end } });
  }
  const editable = await event(appointment.id, "SCHEDULED");
  await event(failed.id, "SCHEDULED");
  await event(canceled.id, "CANCELLED");
  await event(missed.id, "NO_SHOW");
  await event(afterStart.id, "SCHEDULED", new Date("2026-12-21T14:59:00Z"));
  calls.length = 0;
  const early = await dispatchReminderPush(config, new Date("2026-12-21T14:48:00Z"), mockSend);
  assert.equal(early.accepted, 1); // The last fixture is still upcoming and inside its window here.
  calls.length = 0;
  const pair = await Promise.all([dispatchReminderPush(config, initial, mockSend), dispatchReminderPush(config, initial, mockSend)]);
  assert.equal(pair.reduce((a, b) => a + b.accepted, 0), 1);
  assert.equal(pair.reduce((a, b) => a + b.failed, 0), 1);
  assert.deepEqual(calls.sort(), ["https://fcm.googleapis.com/wp/appointment_due", "https://fcm.googleapis.com/wp/appointment_failed"]);
  const failure = await prisma.reminderDelivery.findFirstOrThrow({ where: { kind: "APPOINTMENT", status: "FAILED" } });
  assert.equal(failure.acceptedAt, null);
  await prisma.calendarEvent.update({ where: { id: editable.id }, data: { startsAt: new Date("2026-12-21T16:24:00Z"), endsAt: new Date("2026-12-21T16:54:00Z") } });
  assert.equal((await dispatchReminderPush(config, new Date("2026-12-21T15:18:00Z"), mockSend)).accepted, 0);
  assert.equal((await dispatchReminderPush(config, new Date("2026-12-21T16:00:00Z"), mockSend)).accepted, 1);
  assert.equal(await prisma.reminderDelivery.count({ where: { organizationId: organization.id, userId: appointment.userId!, kind: "APPOINTMENT", status: "ACCEPTED" } }), 2);
  console.log("Synthetic PostgreSQL dispatch: due/completed workouts, due/skipped habits, due/finished check-ins, closed window, privacy, pause, no opt-in, expiry and same-day concurrent dedupe verified with driver stub.");
} finally {
  await prisma.program.deleteMany({ where: { organization: { slug } } });
  await prisma.organization.deleteMany({ where: { slug } });
  await prisma.$disconnect();
}
