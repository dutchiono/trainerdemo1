import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { canManageCoachAssignment, coachAssignmentRoles } from "@/lib/coach-assignment";
import { prisma } from "@/lib/prisma";
import { validConsentOrigin } from "@/lib/consent-origin";

const schema = z.object({
  coachId: z.string().min(1).max(191).nullable(),
  expectedCoachId: z.string().min(1).max(191).nullable(),
}).strict();

export async function PATCH(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !canManageCoachAssignment(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!validConsentOrigin(request.headers.get("origin"), request.headers.get("sec-fetch-site"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a coach from the team or leave this client unassigned." }, { status: 400 });
  }
  const { clientId } = await context.params;
  const { organizationId, id: actorId } = session.user;
  const { coachId, expectedCoachId } = parsed.data;

  return prisma.$transaction(async (tx) => {
    const client = await tx.client.findFirst({
      where: { id: clientId, organizationId },
      select: { assignedTrainerId: true },
    });
    if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
    if (client.assignedTrainerId !== expectedCoachId) {
      return NextResponse.json({ error: "Another coach assignment was saved. Reload this client and try again." }, { status: 409 });
    }

    // This also locks the selected user against concurrent role/activation edits
    // until this assignment commits. No other client or staff fields are written.
    const eligible = coachId === null ? null : (await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT id, name FROM "User"
      WHERE id = ${coachId} AND "organizationId" = ${organizationId} AND "isActive" = true
        AND role::text IN (${coachAssignmentRoles[0]}, ${coachAssignmentRoles[1]}, ${coachAssignmentRoles[2]})
      FOR UPDATE
    `)[0];
    if (coachId !== null && !eligible) {
      return NextResponse.json({ error: "Choose an active coach from this workspace." }, { status: 400 });
    }
    if (client.assignedTrainerId === coachId) {
      return NextResponse.json({ coachId, coachName: eligible?.name ?? null });
    }
    const updated = await tx.client.updateMany({
      where: { id: clientId, organizationId, assignedTrainerId: expectedCoachId },
      data: { assignedTrainerId: coachId },
    });
    if (!updated.count) {
      return NextResponse.json({ error: "Another coach assignment was saved. Reload this client and try again." }, { status: 409 });
    }
    await tx.auditEvent.create({
      data: {
        organizationId, actorId, action: "client.coach_assignment.updated",
        entityType: "Client", entityId: clientId,
        metadata: { previousCoachId: expectedCoachId, coachId },
      },
    });
    return NextResponse.json({ coachId, coachName: eligible?.name ?? null });
  });
}
