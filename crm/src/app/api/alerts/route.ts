import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { optionalCoachingDataEnabled, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";
import { createCoachAlert } from "@/lib/alerts";

const schema = z.object({
  type: z.enum(["EXERCISE_SUBSTITUTED", "INJURY_PAIN", "CANNOT_PERFORM", "FEEDBACK"]),
  clientId: z.string().optional(),
  workoutTemplateId: z.string().optional().nullable(),
  weekNumber: z.number().int().min(1).max(60).optional().nullable(),
  originalMovement: z.string().trim().max(160).optional().nullable(),
  substitutedMovement: z.string().trim().max(160).optional().nullable(),
  bodyArea: z.string().trim().max(60).optional().nullable(),
  painLevel: z.number().int().min(0).max(10).optional().nullable(),
  reason: z.string().trim().max(80).optional().nullable(),
  details: z.string().trim().max(1000).optional().nullable(),
});

const staff = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staff.has(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const alerts = await prisma.coachAlert.findMany({
    where: { organizationId: session.user.organizationId, status: { not: "RESOLVED" } },
    include: { client: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ alerts });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the report" },
      { status: 400 },
    );
  }

  const organizationId = session.user.organizationId;
  const client = await prisma.client.findFirst({
    where:
      session.user.role === "CLIENT"
        ? { userId: session.user.id, organizationId }
        : { id: parsed.data.clientId || "", organizationId },
    select: { id: true, optionalCoachingDataOptInAt: true },
  });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  if (!optionalCoachingDataEnabled(client)) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });

  const result = await createCoachAlert({ ...parsed.data, organizationId, clientId: client.id });
  if (!result) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  return NextResponse.json({ ok: true, ...result }, { status: 201 });
}
