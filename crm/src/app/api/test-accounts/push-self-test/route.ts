import { getServerSession } from "next-auth";
import webPush from "web-push";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requestCoachPushTest, testAttemptAction, testCooldownMs, type CoachSelfTestClaim } from "@/lib/coach-push-self-test";
import { pushError, pushJson, reminderConfig, sameOrigin } from "@/lib/reminder-push-server";
import { mayManageTestAthletes } from "@/lib/test-athlete-access";

export const runtime = "nodejs";

async function authorize() {
  const actor = (await getServerSession(authOptions).catch(() => null))?.user;
  return actor && await mayManageTestAthletes(actor) ? actor : null;
}

export async function GET() {
  if (!await authorize()) return pushError(403, "unavailable");
  const config = reminderConfig();
  return pushJson({ available: Boolean(config), publicKey: config?.publicKey ?? null });
}

export async function POST(request: Request) {
  const config = reminderConfig();
  const result = await requestCoachPushTest(request, {
    allowedOrigin: sameOrigin,
    authorize,
    available: () => Boolean(config),
    claim: (actor, endpoint) => prisma.$transaction(async (tx): Promise<CoachSelfTestClaim> => {
      if (!await mayManageTestAthletes(actor, tx)) return { code: "unavailable" };
      if (await tx.reminderPushDevice.findUnique({ where: { endpoint }, select: { id: true } })) return { code: "in_use" };
      const recent = await tx.auditEvent.findFirst({
        where: {
          organizationId: actor.organizationId, actorId: actor.id, action: testAttemptAction,
          createdAt: { gte: new Date(Date.now() - testCooldownMs) },
        },
        select: { id: true },
      });
      if (recent) return { code: "rate_limited" };
      return tx.auditEvent.create({
        data: {
          organizationId: actor.organizationId, actorId: actor.id, action: testAttemptAction,
          entityType: "NotificationSelfTest", metadata: { status: "attempted" },
        },
        select: { id: true },
      });
    }, { isolationLevel: "Serializable" }),
    send: async (subscription, payload) => {
      // Never send a staff test to an endpoint assigned to an athlete. Check
      // again right before sending; do not update or delete its subscription.
      if (!config || await prisma.reminderPushDevice.findUnique({ where: { endpoint: subscription.endpoint }, select: { id: true } })) return 409;
      const response = await webPush.sendNotification(subscription, payload, {
        TTL: 120, urgency: "normal", topic: "deloco-test", timeout: 4000,
        vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
      });
      return response.statusCode;
    },
    record: async (actor, id, outcome) => {
      const result = await prisma.auditEvent.updateMany({
        where: { id, organizationId: actor.organizationId, actorId: actor.id, action: testAttemptAction },
        data: { metadata: { status: outcome } },
      });
      if (result.count !== 1) throw new Error("Self-test audit record unavailable");
    },
  });
  return pushJson(result.body, result.status);
}
