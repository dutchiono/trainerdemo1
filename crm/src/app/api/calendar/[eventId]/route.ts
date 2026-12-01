import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({ status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional() });

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { eventId } = await context.params;
  const existing = await prisma.calendarEvent.findFirst({ where: { id: eventId, organizationId: session.user.organizationId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  return NextResponse.json(await prisma.calendarEvent.update({ where: { id: eventId }, data: parsed.data }));
}

export async function DELETE(_request: Request, context: { params: Promise<{ eventId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { eventId } = await context.params;
  const result = await prisma.calendarEvent.deleteMany({ where: { id: eventId, organizationId: session.user.organizationId } });
  return result.count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "Event not found" }, { status: 404 });
}
