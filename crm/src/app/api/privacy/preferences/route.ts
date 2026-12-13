import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validConsentOrigin } from "@/lib/consent-origin";

const input = z.object({ enabled: z.boolean() }).strict();

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Sign in to change privacy settings." }, { status: 401 });
  if (session.user.role !== "CLIENT") return NextResponse.json({ error: "Only the athlete can change this setting." }, { status: 403 });
  if (!validConsentOrigin(request.headers.get("origin"), request.headers.get("sec-fetch-site"))) {
    return NextResponse.json({ error: "Update privacy settings from the app." }, { status: 403 });
  }
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ error: "Expected a JSON request." }, { status: 415 });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose whether optional data is on or off." }, { status: 400 });
  const enabled = parsed.data.enabled;
  const result = await prisma.$transaction(async (tx) => {
    const client = await tx.client.findFirst({
      where: { userId: session.user.id, organizationId: session.user.organizationId },
      select: { id: true },
    });
    if (!client) return null;
    await tx.client.update({ where: { id: client.id }, data: { optionalCoachingDataOptInAt: enabled ? new Date() : null } });
    await tx.auditEvent.create({
      data: {
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        action: enabled ? "privacy.optional_coaching_data.enabled" : "privacy.optional_coaching_data.disabled",
        entityType: "Client", entityId: client.id,
      },
    });
    return enabled;
  });
  if (result === null) return NextResponse.json({ error: "Athlete profile not found." }, { status: 404 });
  return NextResponse.json({ enabled: result }, { headers: { "Cache-Control": "no-store" } });
}
