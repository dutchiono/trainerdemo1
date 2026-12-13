import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { resolveAppointmentRange } from "@/lib/appointment-time";
import { appointmentConflictWhere } from "@/lib/calendar-week";
import { prisma } from "@/lib/prisma";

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
  const organizationId = session.user.organizationId;
  if ("status" in parsed.data) {
    const result = await prisma.calendarEvent.updateMany({ where: { id: eventId, organizationId }, data: { status: parsed.data.status } });
    return result.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  if (!organization) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  const range = resolveAppointmentRange(parsed.data.start, parsed.data.end, organization.timezone);
  if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
  const existing = await prisma.calendarEvent.findFirst({
    where: { id: eventId, organizationId, status: "SCHEDULED" },
    select: { trainerId: true, clientId: true },
  });
  if (!existing) return NextResponse.json({ error: "Scheduled appointment not found" }, { status: 404 });
  const conflict = appointmentConflictWhere({ organizationId, ...range, ...existing, excludeId: eventId });
  if (!parsed.data.allowConflict && conflict && await prisma.calendarEvent.findFirst({ where: conflict, select: { id: true } })) {
    return NextResponse.json({ code: "SCHEDULE_CONFLICT", error: "The trainer or athlete already has something scheduled at this time." }, { status: 409 });
  }
  const result = await prisma.calendarEvent.updateMany({
    where: { id: eventId, organizationId, status: "SCHEDULED" },
    data: { startsAt: range.startsAt, endsAt: range.endsAt },
  });
  return result.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Scheduled appointment not found" }, { status: 404 });
}

export async function DELETE(_request: Request, context: { params: Promise<{ eventId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { eventId } = await context.params;
  const result = await prisma.calendarEvent.deleteMany({ where: { id: eventId, organizationId: session.user.organizationId } });
  return result.count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "Event not found" }, { status: 404 });
}
