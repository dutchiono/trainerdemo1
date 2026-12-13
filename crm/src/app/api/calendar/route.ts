import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { resolveAppointmentRange } from "@/lib/appointment-time";
import { appointmentConflictWhere } from "@/lib/calendar-week";
import { prisma } from "@/lib/prisma";

const eventSchema = z.object({
  title: z.string().trim().min(1).max(120),
  clientId: z.string().nullable().optional(),
  trainerId: z.string().nullable().optional(),
  type: z.enum(["SESSION", "CONSULTATION", "CHECK_IN", "ROUTINE", "BLOCKED"]),
  start: z.string().length(16),
  end: z.string().length(16),
  allowConflict: z.boolean().optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = eventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid event" }, { status: 400 });
  const organizationId = session.user.organizationId;
  if (parsed.data.clientId && !(await prisma.client.findFirst({ where: { id: parsed.data.clientId, organizationId }, select: { id: true } }))) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  if (parsed.data.trainerId && !(await prisma.user.findFirst({ where: { id: parsed.data.trainerId, organizationId, isActive: true }, select: { id: true } }))) return NextResponse.json({ error: "Trainer not found" }, { status: 404 });
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  if (!organization) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  const { start, end, allowConflict, ...fields } = parsed.data;
  const range = resolveAppointmentRange(start, end, organization.timezone);
  if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
  const conflict = appointmentConflictWhere({ organizationId, ...range, trainerId: fields.trainerId, clientId: fields.clientId });
  if (!allowConflict && conflict && await prisma.calendarEvent.findFirst({ where: conflict, select: { id: true } })) {
    return NextResponse.json({ code: "SCHEDULE_CONFLICT", error: "The selected trainer or athlete already has something scheduled at this time." }, { status: 409 });
  }
  const event = await prisma.calendarEvent.create({ data: { ...fields, startsAt: range.startsAt, endsAt: range.endsAt, organizationId, createdById: session.user.id, clientId: fields.clientId || null, trainerId: fields.trainerId || null } });
  return NextResponse.json(event, { status: 201 });
}
