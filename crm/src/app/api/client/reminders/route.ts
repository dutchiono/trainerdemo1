import { prisma } from "@/lib/prisma";
import { smallJson, subscriptionInput } from "@/lib/reminder-push-policy";
import { currentAthlete, pushError, pushJson, readEndpoint, reminderConfig, sameOrigin } from "@/lib/reminder-push-server";

export const runtime = "nodejs";

export async function GET() {
  if (!await currentAthlete()) return pushError(403, "unavailable");
  const config = reminderConfig();
  return pushJson({ available: Boolean(config), publicKey: config?.publicKey ?? null });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return pushError(403, "unavailable");
  const userId = await currentAthlete();
  if (!userId) return pushError(403, "unavailable");
  if (!reminderConfig()) return pushError(503, "unavailable");
  const data = subscriptionInput.safeParse(await smallJson(request));
  if (!data.success) return pushError(400, "invalid_device");
  const { subscription: { endpoint, keys: { p256dh, auth } }, timeZone } = data.data;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.reminderPushDevice.findUnique({ where: { endpoint }, select: { id: true, userId: true } });
      if (existing) {
        if (existing.userId !== userId) return "device_reconnect";
        await tx.reminderPushDevice.update({ where: { id: existing.id }, data: { p256dh, auth, timeZone } });
        return null;
      }
      if (await tx.reminderPushDevice.count({ where: { userId } }) >= 5) return "device_limit";
      await tx.reminderPushDevice.create({ data: { userId, endpoint, p256dh, auth, timeZone } });
      return null;
    }, { isolationLevel: "Serializable" });
    return result ? pushError(409, result) : pushJson({ ok: true });
  } catch {
    // A concurrent enrollment can be retried; do not expose Prisma or device URLs.
    return pushError(409, "try_again");
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return pushError(403, "unavailable");
  const userId = await currentAthlete(false);
  if (!userId) return pushError(403, "unavailable");
  const endpoint = await readEndpoint(request);
  if (!endpoint) return pushError(400, "invalid_device");
  await prisma.reminderPushDevice.deleteMany({ where: { userId, endpoint } });
  return pushJson({ ok: true });
}
