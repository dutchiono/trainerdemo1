import webPush from "web-push";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { dailyCoachingPlan, latestDailyEntries } from "@/lib/daily-coaching";
import { prisma } from "@/lib/prisma";
import { hasDueReminder, isPushEndpoint, reminderPushPayload, reminderWindow } from "@/lib/reminder-push-policy";

type Device = { id: string; userId: string; updatedAt: Date; endpoint: string; p256dh: string; auth: string; timeZone: string };
type Config = { subject: string; publicKey: string; privateKey: string };

async function pendingForAthlete(userId: string, organizationId: string, now: Date) {
  const { client, programData, todayKey, currentWeekMonday } = await getClientWorkspaceData({
    organizationId, userId, role: "CLIENT", previewClientId: null, now,
  });
  if (!client || client.status !== "ACTIVE") return false;
  const optionalCoachingEnabled = Boolean(client.optionalCoachingDataOptInAt);
  const assignment = client.programAssignments[0];
  const slot = programData?.currentWeekSlots.find((day) => day.isToday);
  const assigned = Boolean(assignment && slot && (!assignment.endsOn || assignment.endsOn.toISOString().slice(0, 10) >= todayKey));
  const { items } = optionalCoachingEnabled && assigned ? dailyCoachingPlan(programData, null) : { items: [] };
  const unchecked = items.filter(({ kind }) => kind === "HABIT");
  const rows = unchecked.length ? await prisma.dailyCoachingLog.findMany({
    where: { clientId: client.id, dayKey: todayKey, itemKey: { in: unchecked.map(({ key }) => key) } },
    orderBy: { id: "desc" },
    select: { itemKey: true, status: true },
  }) : [];
  return hasDueReminder({
    todayKey, weekMonday: currentWeekMonday,
    latestCheckInWeek: client.checkIns[0]?.weekOf?.toISOString().slice(0, 10) ?? null,
    assigned, optionalCoachingEnabled, workouts: slot?.workouts ?? [], items: unchecked,
    entries: new Map(latestDailyEntries(rows).map(({ itemKey, status }) => [itemKey, status])),
  });
}

export async function claimReminderDevice(device: Pick<Device, "id" | "userId" | "updatedAt">, day: string) {
  // Claim before making a provider request: two ticks, a clock change, or an
  // ambiguous provider response cannot cause duplicate alerts on this device.
  const claimed = await prisma.reminderPushDevice.updateMany({
    where: {
      id: device.id, userId: device.userId, updatedAt: device.updatedAt,
      OR: [{ lastSentDay: null }, { lastSentDay: { lt: day } }],
      user: { isActive: true, role: "CLIENT", clientProfile: { status: "ACTIVE" } },
    },
    data: { lastSentDay: day },
  });
  return claimed.count === 1;
}

export async function dispatchReminderPush(config: Config, now = new Date(), send = webPush.sendNotification) {
  const result = { scanned: 0, accepted: 0, expired: 0, failed: 0 };
  const due = new Map<string, boolean>();
  const stopAt = Date.now() + 45_000;
  let after: string | undefined;
  for (;;) {
    const devices = await prisma.reminderPushDevice.findMany({
      where: { id: after ? { gt: after } : undefined, user: { isActive: true, role: "CLIENT", clientProfile: { status: "ACTIVE" } } },
      select: {
        id: true, userId: true, updatedAt: true, endpoint: true, p256dh: true, auth: true, timeZone: true, lastSentDay: true,
        user: { select: { organizationId: true, clientProfile: { select: { organizationId: true } } } },
      },
      orderBy: { id: "asc" }, take: 75,
    });
    if (!devices.length) return result;
    for (const device of devices) {
      if (Date.now() >= stopAt || result.scanned >= 3000) return result;
      result.scanned++;
      if (device.user.organizationId !== device.user.clientProfile?.organizationId) continue;
      const day = reminderWindow(now, device.timeZone);
      if (!day || (device.lastSentDay && device.lastSentDay >= day) || !isPushEndpoint(device.endpoint)) continue;
      try {
        let pending = due.get(device.userId);
        if (pending === undefined) {
          pending = await pendingForAthlete(device.userId, device.user.organizationId, now);
          due.set(device.userId, pending);
        }
        if (!pending || !await claimReminderDevice(device, day)) continue;
        // web-push uses Node HTTPS directly, with no redirect following; both
        // enrollment and this sender restrict the destination to push providers.
        await send({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, reminderPushPayload, {
          TTL: 300, urgency: "normal", topic: "deloco-today", timeout: 4000,
          vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
        });
        result.accepted++;
      } catch (error) {
        const code = typeof error === "object" && error && "statusCode" in error ? error.statusCode : null;
        if (code === 404 || code === 410) {
          await prisma.reminderPushDevice.deleteMany({
            where: { id: device.id, userId: device.userId, endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
          });
          result.expired++;
        } else result.failed++;
      }
    }
    after = devices.at(-1)?.id;
  }
}
