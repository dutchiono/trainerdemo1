import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { resolveAppointmentRange } from "@/lib/appointment-time";
import { appointmentConflictResponse, auditAppointmentOverride, calendarWrite, hasAppointmentConflict } from "@/lib/calendar-write";

const updateSchema = z.union([
  z.strictObject({ status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]) }),
  z.strictObject({ start: z.string().length(16), end: z.string().length(16), allowConflict: z.boolean().optional() }),
]);

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { eventId } = await context.params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  const { organizationId, id: actorId } = session.user;
  const data = parsed.data;
  return calendarWrite(organizationId, async (tx) => {
    const existing = await tx.calendarEvent.findFirst({
      where: { id: eventId, organizationId },
      select: { status: true, trainerId: true, clientId: true, startsAt: true, endsAt: true },
    });
    if (!existing) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    const assignment = { organizationId, trainerId: existing.trainerId, clientId: existing.clientId, excludeId: eventId };
    if ("status" in data) {
      if (data.status === existing.status) return NextResponse.json({ ok: true });
      if (data.status === "SCHEDULED" && await hasAppointmentConflict(tx, { ...assignment, startsAt: existing.startsAt, endsAt: existing.endsAt })) {
        return appointmentConflictResponse();
      }
      await tx.calendarEvent.updateMany({ where: { id: eventId, organizationId }, data: { status: data.status } });
      return NextResponse.json({ ok: true });
    }
    if (existing.status !== "SCHEDULED") return NextResponse.json({ error: "Scheduled appointment not found" }, { status: 404 });
    const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
    if (!organization) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    const range = resolveAppointmentRange(data.start, data.end, organization.timezone);
    if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
    const conflict = await hasAppointmentConflict(tx, { ...assignment, ...range });
    if (conflict && !data.allowConflict) return appointmentConflictResponse();
    const result = await tx.calendarEvent.updateMany({
      where: { id: eventId, organizationId, status: "SCHEDULED" },
      data: { startsAt: range.startsAt, endsAt: range.endsAt },
    });
    if (!result.count) return NextResponse.json({ error: "Scheduled appointment not found" }, { status: 404 });
    if (conflict && data.allowConflict) await auditAppointmentOverride(tx, organizationId, actorId, eventId);
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ eventId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { eventId } = await context.params;
  const organizationId = session.user.organizationId;
  return calendarWrite(organizationId, async (tx) => {
    const result = await tx.calendarEvent.deleteMany({ where: { id: eventId, organizationId } });
    return result.count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "Event not found" }, { status: 404 });
  });
}
