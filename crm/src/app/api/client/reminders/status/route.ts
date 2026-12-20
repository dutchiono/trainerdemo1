import { prisma } from "@/lib/prisma";
import { currentAthlete, pushError, pushJson, readEndpoint, sameOrigin } from "@/lib/reminder-push-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return pushError(403, "unavailable");
  const userId = await currentAthlete(false);
  if (!userId) return pushError(403, "unavailable");
  const endpoint = await readEndpoint(request);
  if (!endpoint) return pushError(400, "invalid_device");
  const device = await prisma.reminderPushDevice.findFirst({ where: { userId, endpoint }, select: { id: true } });
  return pushJson({ enabled: Boolean(device) });
}
