import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({ clientId: z.string().min(1), programId: z.string().min(1), startsOn: z.string().date(), trackKey: z.string().trim().min(1).max(80).default("STANDARD"), weekOffset: z.coerce.number().int().min(0).max(259).default(0) });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Select a client, program, and start date" }, { status: 400 });
  const organizationId = session.user.organizationId;
  const [client, program] = await Promise.all([
    prisma.client.findFirst({ where: { id: parsed.data.clientId, organizationId }, select: { id: true } }),
    prisma.program.findFirst({ where: { id: parsed.data.programId, organizationId, status: "ACTIVE", workoutRevisions: { some: { active: true } } }, select: { id: true } }),
  ]);
  if (!client || !program) return NextResponse.json({ error: "Client or workout program not found" }, { status: 404 });
  const assignment = await prisma.programAssignment.create({ data: { clientId: client.id, programId: program.id, assignedById: session.user.id, startsOn: new Date(`${parsed.data.startsOn}T12:00:00Z`), trackKey: parsed.data.trackKey.toUpperCase().replace(/[^A-Z0-9_-]/g, "_"), weekOffset: parsed.data.weekOffset } });
  await prisma.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, actorId: session.user.id, type: "ASSIGNED", metadata: { startsOn: parsed.data.startsOn, trackKey: assignment.trackKey, weekOffset: assignment.weekOffset } } });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: "workout_program.assigned", entityType: "ProgramAssignment", entityId: assignment.id } });
  return NextResponse.json({ id: assignment.id }, { status: 201 });
}
