import { randomUUID } from "node:crypto";
import webPush from "web-push";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { dailyCoachingPlan, latestDailyEntries, currentDailyEntry } from "@/lib/daily-coaching";
import { prisma } from "@/lib/prisma";
import { dueReminderItems, isPushEndpoint, reminderWindow } from "@/lib/reminder-push-policy";
import type { Prisma } from "@/generated/prisma/client";

type Device = { id: string; userId: string; updatedAt: Date; endpoint: string; p256dh: string; auth: string; timeZone: string };
type Config = { subject: string; publicKey: string; privateKey: string };
export type ReminderTarget =
  | { kind: "HABIT"; clientId: string; assignmentId: string | null; dayKey: string; itemKey: string }
  | { kind: "WORKOUT"; clientId: string; assignmentId: string; weekNumber: number; templateId: string; sourceDayNumber: number; assignedTemplate: boolean }
  | { kind: "CHECK_IN"; clientId: string; weekOf: string }
  | { kind: "APPOINTMENT"; clientId: string; eventId: string; startsAt: string };

const maxTargets = 32;
const appointmentWindow = 30 * 60_000;
const retention = 90 * 86_400_000;
const eligibleType = ["SESSION", "CONSULTATION", "CHECK_IN"] as const;

export async function programReminderTargets(userId: string, organizationId: string, now: Date): Promise<ReminderTarget[]> {
  const { client, programData, todayKey, currentWeekMonday } = await getClientWorkspaceData({
    organizationId, userId, role: "CLIENT", previewClientId: null, now,
  });
  if (!client || client.status !== "ACTIVE") return [];
  const optional = Boolean(client.optionalCoachingDataOptInAt);
  const assignment = client.programAssignments.find(row=>row.id===programData?.workoutAssignmentId);
  const slot = programData?.currentWeekSlots.find((day) => day.isToday);
  const assigned = Boolean(programData && slot);
  const targets: ReminderTarget[] = [];
  const unchecked = optional && assigned ? dailyCoachingPlan(programData, null).items.filter(({ kind }) => kind === "HABIT") : [];
  const rows = unchecked.length ? await prisma.dailyCoachingLog.findMany({
    where: { clientId: client.id, dayKey: todayKey, itemKey: { in: unchecked.map(({ key }) => key) } },
    orderBy: { id: "desc" },
    select: { itemKey: true, status: true, actual:true,assignmentId:true,target:true },
  }) : [];
  const pending = dueReminderItems({
    todayKey, weekMonday: currentWeekMonday, latestCheckInWeek: client.checkIns[0]?.weekOf?.toISOString().slice(0, 10) ?? null,
    assigned, optionalCoachingEnabled: optional, workouts: slot?.workouts ?? [], items: unchecked,
    entries: new Map(latestDailyEntries(rows).flatMap(row => {
      const item=unchecked.find(candidate=>candidate.key===row.itemKey);
      return item&&currentDailyEntry(item,row) ? [[row.itemKey,row.status] as const] : [];
    })),
  });
  if (pending.checkIn) targets.push({ kind: "CHECK_IN", clientId: client.id, weekOf: currentWeekMonday });
  if (assignment && programData) for (const { template, sourceDayNumber } of pending.workouts) {
    targets.push({ kind: "WORKOUT", clientId: client.id, assignmentId: assignment.id,
      weekNumber: programData.currentWeek, templateId: template.id, sourceDayNumber,
      assignedTemplate: assignment.assignedWorkoutTemplates.some((row) => row.id === template.id) });
  }
  for (const item of pending.habits) {
    targets.push({ kind: "HABIT", clientId: client.id, assignmentId: item.assignmentId, dayKey: todayKey, itemKey: item.key });
  }
  return targets.slice(0, maxTargets);
}

function enrolled(device: Pick<Device, "id" | "userId" | "updatedAt">, organizationId: string) {
  return {
    id: device.id, userId: device.userId, updatedAt: device.updatedAt,
    user: { isActive: true, role: "CLIENT" as const, organizationId, clientProfile: { status: "ACTIVE" as const, organizationId } },
  };
}

async function claimReminder(device: Device, organizationId: string, now: Date,
  kind: "PROGRAM" | "APPOINTMENT", dedupeKey: string, targets: ReminderTarget[], day?: string) {
  return prisma.$transaction(async (tx) => {
    if (kind === "PROGRAM") {
      if (!day) return null;
      const claimed = await tx.reminderPushDevice.updateMany({
        where: { ...enrolled(device, organizationId), OR: [{ lastSentDay: null }, { lastSentDay: { lt: day } }] },
        data: { lastSentDay: day },
      });
      if (claimed.count !== 1) return null;
    } else if (!await tx.reminderPushDevice.findFirst({ where: enrolled(device, organizationId), select: { id: true } })) {
      return null;
    }
    const id = randomUUID();
    const saved = await tx.reminderDelivery.createMany({
      data: { id, deviceId: device.id, userId: device.userId, organizationId, kind, dedupeKey, targets, createdAt: now },
      skipDuplicates: true,
    });
    return saved.count === 1 ? id : null;
  });
}

function appointmentsWhere(organizationId: string, clientId: string, optional: boolean, now: Date): Prisma.CalendarEventWhereInput {
  return {
    organizationId, clientId, status: "SCHEDULED",
    type: { in: eligibleType.filter((value) => value !== "CHECK_IN" || optional) },
    startsAt: { gt: now, lte: new Date(now.getTime() + appointmentWindow) },
    client: { organizationId, status: "ACTIVE", ...(optional ? { optionalCoachingDataOptInAt: { not: null } } : {}) },
  };
}

export async function dispatchReminderPush(config: Config, now = new Date(), send = webPush.sendNotification) {
  const result = { scanned: 0, accepted: 0, expired: 0, failed: 0 };
  const due = new Map<string, ReminderTarget[]>();
  const loopStart = Date.now();
  const stopAt = loopStart + 45_000;
  const current = () => new Date(now.getTime() + Date.now() - loopStart);
  const cutoff = new Date(now.getTime() - retention);
  const stale = await prisma.reminderDelivery.findMany({ where: { createdAt: { lt: cutoff } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 500 });
  if (stale.length) await prisma.reminderDelivery.deleteMany({ where: { id: { in: stale.map(({ id }) => id) }, createdAt: { lt: cutoff } } });

  async function transmit(device: Device, id: string, appointment?: Date) {
    const sentAt = current();
    const ttl = appointment ? Math.min(300, Math.floor((appointment.getTime() - sentAt.getTime()) / 1000)) : 300;
    if (ttl < 1) {
      await prisma.reminderDelivery.update({ where: { id }, data: { status: "SKIPPED" } });
      return;
    }
    let outcome: "ACCEPTED" | "EXPIRED" | "FAILED";
    try {
      // Same endpoint allowlist as enrollment; web-push does not follow redirects.
      const response = await send({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({ type: "trainer-reminder", reminderKind: appointment ? "appointment" : "program", deliveryId: id }), {
          TTL: ttl, urgency: "normal", topic: appointment ? id.replaceAll("-", "") : "deloco-today", timeout: 4000,
          vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
        });
      outcome = response.statusCode >= 200 && response.statusCode < 300 ? "ACCEPTED" : "FAILED";
    } catch (error) {
      const code = typeof error === "object" && error && "statusCode" in error ? error.statusCode : null;
      outcome = code === 404 || code === 410 ? "EXPIRED" : "FAILED";
    }
    await prisma.reminderDelivery.update({ where: { id }, data: { status: outcome, acceptedAt: outcome === "ACCEPTED" ? current() : null } });
    if (outcome === "ACCEPTED") result.accepted++;
    else if (outcome === "EXPIRED") {
      await prisma.reminderPushDevice.deleteMany({
        where: { id: device.id, userId: device.userId, endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
      });
      result.expired++;
    } else result.failed++;
  }

  let after: string | undefined;
  for (;;) {
    const devices = await prisma.reminderPushDevice.findMany({
      where: { id: after ? { gt: after } : undefined, user: { isActive: true, role: "CLIENT", clientProfile: { status: "ACTIVE" } } },
      select: {
        id: true, userId: true, updatedAt: true, endpoint: true, p256dh: true, auth: true, timeZone: true, lastSentDay: true,
        user: { select: { organizationId: true, clientProfile: { select: { id: true, organizationId: true, optionalCoachingDataOptInAt: true } } } },
      },
      orderBy: { id: "asc" }, take: 75,
    });
    if (!devices.length) return result;
    for (const device of devices) {
      if (Date.now() >= stopAt || result.scanned >= 3000) return result;
      result.scanned++;
      const { organizationId, clientProfile } = device.user;
      if (!clientProfile || organizationId !== clientProfile.organizationId || !isPushEndpoint(device.endpoint)) continue;
      try {
        const where = appointmentsWhere(organizationId, clientProfile.id, Boolean(clientProfile.optionalCoachingDataOptInAt), current());
        const appointments = await prisma.calendarEvent.findMany({
          where, select: { id: true, startsAt: true }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 12,
        });
        for (const event of appointments) {
          if (Date.now() >= stopAt) return result;
          const startsAt = event.startsAt.toISOString();
          const id = await claimReminder(device, organizationId, current(), "APPOINTMENT",
            "appointment:" + event.id + ":" + startsAt, [{ kind: "APPOINTMENT", clientId: clientProfile.id, eventId: event.id, startsAt }]);
          if (!id) continue;
          const fresh = await prisma.calendarEvent.findFirst({
            where: { AND: [appointmentsWhere(organizationId, clientProfile.id, Boolean(clientProfile.optionalCoachingDataOptInAt), current()),
              { id: event.id, startsAt: event.startsAt }] },
            select: { id: true },
          });
          const permission = await prisma.reminderPushDevice.findFirst({ where: enrolled(device, organizationId), select: { id: true } });
          if (!fresh || !permission) {
            await prisma.reminderDelivery.update({ where: { id }, data: { status: "SKIPPED" } });
            continue;
          }
          await transmit(device, id, event.startsAt);
        }
        const tick = current();
        const day = reminderWindow(now, device.timeZone);
        if (!day || (device.lastSentDay && device.lastSentDay >= day)) continue;
        let pending = due.get(device.userId);
        if (pending === undefined) {
          pending = await programReminderTargets(device.userId, organizationId, tick);
          due.set(device.userId, pending);
        }
        if (!pending.length) continue;
        const id = await claimReminder(device, organizationId, tick, "PROGRAM", "program:" + day, pending, day);
        if (id) await transmit(device, id);
      } catch {
        result.failed++;
      }
    }
    after = devices.at(-1)?.id;
  }
}
