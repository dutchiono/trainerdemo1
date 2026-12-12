import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const input = z.object({ enabled: z.boolean() }).strict();

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Sign in to change privacy settings." }, { status: 401 });
  if (session.user.role !== "CLIENT") return NextResponse.json({ error: "Only the athlete can change this setting." }, { status: 403 });
  // This endpoint is same-origin only; do not accept cross-site authenticated writes.
  const origin = request.headers.get("origin");
  const expectedOrigins = [process.env.APP_URL, process.env.NEXTAUTH_URL, request.url].filter(Boolean);
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const proxyHost = request.headers.get("host");
      const sameHost = proxyHost && parsedOrigin.host === proxyHost && parsedOrigin.protocol === "https:";
      if (request.headers.get("sec-fetch-site") === "cross-site"
          || (!sameHost && !expectedOrigins.some((value) => value && parsedOrigin.origin === new URL(value).origin))) {
        return NextResponse.json({ error: "Update privacy settings from the app." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Update privacy settings from the app." }, { status: 403 });
    }
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "Expected a JSON request." }, { status: 415 });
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
