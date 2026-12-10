import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({ status: z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]) });

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid status" }, { status: 400 });
  const { assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({ where: { id: assignmentId, program: { organizationId: session.user.organizationId } }, select: { id: true } });
  if (!assignment) return NextResponse.json({ error: "Client program not found" }, { status: 404 });
  const endsOn = parsed.data.status === "ACTIVE" ? null : new Date();
  await prisma.$transaction([
    prisma.programAssignment.update({ where: { id: assignment.id }, data: { status: parsed.data.status, endsOn } }),
    prisma.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, actorId: session.user.id, type: `STATUS_${parsed.data.status}`, metadata: { status: parsed.data.status, endsOn: endsOn?.toISOString() || null } } }),
  ]);
  return NextResponse.json({ ok: true });
}
