import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { resolveAppointmentRange } from "@/lib/appointment-time";
import { appointmentConflictResponse, auditAppointmentOverride, calendarWrite, hasAppointmentConflict } from "@/lib/calendar-write";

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
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = eventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid event" }, { status: 400 });
  const { organizationId, id: actorId } = session.user;
  const { start, end, allowConflict, ...fields } = parsed.data;
  return calendarWrite(organizationId, async (tx) => {
    if (fields.clientId && !(await tx.client.findFirst({ where: { id: fields.clientId, organizationId }, select: { id: true } }))) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }
    if (fields.trainerId && !(await tx.user.findFirst({ where: { id: fields.trainerId, organizationId, isActive: true }, select: { id: true } }))) {
      return NextResponse.json({ error: "Trainer not found" }, { status: 404 });
    }
    const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
    if (!organization) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    const range = resolveAppointmentRange(start, end, organization.timezone);
    if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
    const conflict = await hasAppointmentConflict(tx, { organizationId, ...range, trainerId: fields.trainerId, clientId: fields.clientId });
    if (conflict && !allowConflict) return appointmentConflictResponse();
    const event = await tx.calendarEvent.create({
      data: { ...fields, startsAt: range.startsAt, endsAt: range.endsAt, organizationId, createdById: actorId, clientId: fields.clientId || null, trainerId: fields.trainerId || null },
    });
    if (conflict && allowConflict) await auditAppointmentOverride(tx, organizationId, actorId, event.id);
    return NextResponse.json(event, { status: 201 });
  });
}
