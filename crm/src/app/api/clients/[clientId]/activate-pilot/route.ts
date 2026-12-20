import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { mayActivatePilotLead, pilotInviteAcceptedAction, requiresAthleteInvite } from "@/lib/athlete-pilot";
import { publicSignupVerifiedAction } from "@/lib/public-athlete-signup";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !mayActivatePilotLead(session.user.role)) {
    return NextResponse.json({ error: "Only a workspace owner or admin can activate a pilot athlete." }, { status: 403 });
  }
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const origins = [process.env.APP_URL, process.env.NEXTAUTH_URL, request.url].filter(Boolean);
  const expected = origin && origins.some((value) => {
    try { return new URL(value!).origin === origin; } catch { return false; }
  });
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")
    || (origin && !expected && origin !== `https://${host}`)) {
    return NextResponse.json({ error: "Use the athlete profile to activate this pilot." }, { status: 403 });
  }
  const { clientId } = await context.params;
  const { organizationId, id: ownerId } = session.user;
  const activated = await prisma.$transaction(async (tx) => {
    const lead = await tx.client.findFirst({
      where: { id: clientId, organizationId, status: "LEAD", user: { is: { organizationId, role: "CLIENT", isActive: true } } },
      select: { id: true, userId: true },
    });
    if (!lead?.userId) return false;
    const acceptance = await tx.auditEvent.findFirst({
      where: { organizationId, actorId: lead.userId, action: { in: requiresAthleteInvite() ? [pilotInviteAcceptedAction] : [pilotInviteAcceptedAction, publicSignupVerifiedAction] }, entityType: "Client", entityId: lead.id },
      select: { id: true },
    });
    if (!acceptance) return false;
    const change = await tx.client.updateMany({
      where: { id: lead.id, organizationId, status: "LEAD", userId: lead.userId, user: { is: { organizationId, role: "CLIENT", isActive: true } } },
      data: { status: "ACTIVE" },
    });
    if (change.count !== 1) return false;
    await tx.auditEvent.create({ data: { organizationId, actorId: ownerId, action: "athlete.pilot_lead.activated", entityType: "Client", entityId: lead.id } });
    return true;
  });
  return activated ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "No eligible invite-accepted pilot lead was found." }, { status: 404 });
}
