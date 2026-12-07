import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a program name").max(120),
  description: z.string().trim().max(2000).optional(),
  durationWeeks: z.number().int().min(1).max(260),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the program details" }, { status: 400 });

  const payload = parsed.data;
  const program = await prisma.$transaction(async (tx) => {
    const created = await tx.program.create({ data: {
      organizationId: session.user.organizationId,
      createdById: session.user.id,
      name: payload.name,
      description: payload.description || null,
      durationWeeks: payload.durationWeeks,
      status: "DRAFT",
    } });
    await tx.workoutPlanRevision.create({ data: {
      programId: created.id,
      revisionKey: `draft:${created.id}`,
      phaseName: "Starting point",
      phaseStage: "START",
      startWeek: 1,
      endWeek: Math.min(4, payload.durationWeeks),
      trackKey: "STANDARD",
      active: true,
    } });
    return created;
  });

  await prisma.auditEvent.create({ data: {
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    action: "workout_program.created",
    entityType: "Program",
    entityId: program.id,
    metadata: { name: program.name, durationWeeks: program.durationWeeks },
  } });
  return NextResponse.json({ id: program.id }, { status: 201 });
}
