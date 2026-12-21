import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { currentAthlete, pushError, pushJson, sameOrigin } from "@/lib/reminder-push-server";
import { smallJson } from "@/lib/reminder-push-policy";

const deliveryInput = z.object({ id: z.uuidv4() }).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return pushError(403, "unavailable");
  const userId = await currentAthlete();
  if (!userId) return pushError(403, "unavailable");
  const parsed = deliveryInput.safeParse(await smallJson(request));
  if (!parsed.success) return pushError(400, "invalid_request");
  const now = new Date();
  const user = await prisma.user.findFirst({
    where: { id: userId, role: "CLIENT", isActive: true }, select: { organizationId: true },
  });
  if (!user) return pushError(403, "unavailable");
  await prisma.reminderDelivery.updateMany({
    where: {
      id: parsed.data.id, userId, organizationId: user.organizationId, status: "ACCEPTED",
      acceptedAt: { gte: new Date(now.getTime() - 90 * 86_400_000), lte: now }, openedAt: null,
      user: { role: "CLIENT", isActive: true, organizationId: user.organizationId,
        clientProfile: { status: "ACTIVE", organizationId: user.organizationId } },
    },
    data: { openedAt: now },
  });
  // Same response for another athlete's ID, nonexistent IDs and already logged taps.
  return pushJson({ ok: true });
}
