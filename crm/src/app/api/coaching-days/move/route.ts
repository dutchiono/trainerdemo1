import { assignedWorkoutWeek } from "@/lib/workout-sync-coverage";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, isoDayOfWeek, zonedDateKey } from "@/lib/client-experience";
import { assignmentWeekStart, assignmentDayDate } from "@/lib/calendar-day-key";
import { selectPhaseForWeek } from "@/lib/program-phases";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";

const schema = z.object({
  assignmentId: z.string().min(1),
  weekNumber: z.number().int().min(1).max(260),
  sourceDayNumber: z.number().int().min(1).max(7),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(["WHOLE_DAY", "WORKOUT_ONLY"]).default("WHOLE_DAY"),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the move" }, { status: 400 });
  const payload = parsed.data;
  return prisma.$transaction(async(tx)=>{
  await tx.$queryRaw`SELECT "id" FROM "ProgramAssignment" WHERE "id" = ${payload.assignmentId} FOR UPDATE`;
  const assignment = await tx.programAssignment.findFirst({
    where: { id: payload.assignmentId, program: { organizationId: session.user.organizationId } },
    include: {
      client: { select: { userId: true, organization: { select: { timezone: true } } } },
      assignedWorkoutTemplates: true,
      coachingDayMoves: { where: { weekNumber: payload.weekNumber } },
      workoutSessions: { where: { weekNumber: payload.weekNumber } },
      program: { include: { workoutRevisions: { where: { active: true }, include: { templates: true } } } },
    },
  });
  if (!assignment || (session.user.role === "CLIENT" && assignment.client.userId !== session.user.id)) return NextResponse.json({ error: "Program assignment not found" }, { status: 404 });

  const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
  const revisions: Array<{ trackKey: string; startWeek: number; endWeek: number; templates: Array<{ id: string; scheduledDays: number[] }> }> = snapshot?.workout?.workoutRevisions || assignment.program.workoutRevisions;
  const revision = assignment.assignedWorkoutTemplates.length ? assignedWorkoutWeek(assignment.assignedWorkoutTemplates,assignment.trackKey,payload.weekNumber) : selectPhaseForWeek(revisions, assignment.trackKey, payload.weekNumber);
  if (!revision) return NextResponse.json({ error: "No active phase for this week" }, { status: 409 });
  const sourceTemplates = revision.templates.filter((template) => template.scheduledDays.includes(payload.sourceDayNumber));
  if (!sourceTemplates.length) return NextResponse.json({ error: "That program day has no workout to move" }, { status: 409 });
  const completed = assignment.workoutSessions.some((item) => sourceTemplates.some(t=>t.id===(item.assignedWorkoutTemplateId||item.workoutTemplateId))&&(item.status==="COMPLETED"||item.status==="IN_PROGRESS"));
  if (completed) return NextResponse.json({ error: "Completed coaching days cannot be moved" }, { status: 409 });

  const startKey = assignment.startsOn.toISOString().slice(0, 10);
  const weekStart = addDays(assignmentWeekStart(startKey, snapshot?.weekStartsSunday), (payload.weekNumber - 1) * 7);
  if (assignmentWeekStart(payload.targetDate, snapshot?.weekStartsSunday) !== weekStart || payload.targetDate < startKey || (assignment.endsOn && payload.targetDate > assignment.endsOn.toISOString().slice(0, 10))) return NextResponse.json({ error: "Move or swap within the selected program week" }, { status: 400 });
  const today = zonedDateKey(new Date(), assignment.client.organization.timezone);
  if (payload.targetDate < today) return NextResponse.json({ error: "Past days cannot be changed" }, { status: 409 });
  const targetDayNumber = isoDayOfWeek(payload.targetDate);
  const targetFor = (source: number) => {
    const move = assignment.coachingDayMoves.find((item) => item.sourceDayNumber === source);
    return move ? isoDayOfWeek(move.scheduledFor.toISOString().slice(0, 10)) : source;
  };
  const sourceCurrentDay = targetFor(payload.sourceDayNumber);
  if (sourceCurrentDay === targetDayNumber) return NextResponse.json({ ok: true });
  const programDays = [...new Set(revision.templates.flatMap((template) => template.scheduledDays))];
  const displacedSource = programDays.find((source) => source !== payload.sourceDayNumber && targetFor(source) === targetDayNumber);

    await tx.coachingDayMove.upsert({
      where: { programAssignmentId_weekNumber_sourceDayNumber: { programAssignmentId: assignment.id, weekNumber: payload.weekNumber, sourceDayNumber: payload.sourceDayNumber } },
      create: { programAssignmentId: assignment.id, weekNumber: payload.weekNumber, sourceDayNumber: payload.sourceDayNumber, scheduledFor: new Date(`${payload.targetDate}T12:00:00Z`), mode: payload.mode, movedById: session.user.id },
      update: { scheduledFor: new Date(`${payload.targetDate}T12:00:00Z`), mode: payload.mode, movedById: session.user.id },
    });
    if (displacedSource) {
      const swapDate = assignmentDayDate(startKey, payload.weekNumber, sourceCurrentDay, snapshot?.weekStartsSunday);
      await tx.coachingDayMove.upsert({
        where: { programAssignmentId_weekNumber_sourceDayNumber: { programAssignmentId: assignment.id, weekNumber: payload.weekNumber, sourceDayNumber: displacedSource } },
        create: { programAssignmentId: assignment.id, weekNumber: payload.weekNumber, sourceDayNumber: displacedSource, scheduledFor: new Date(`${swapDate}T12:00:00Z`), mode: payload.mode, movedById: session.user.id },
        update: { scheduledFor: new Date(`${swapDate}T12:00:00Z`), mode: payload.mode, movedById: session.user.id },
      });
    }
    await tx.programAssignmentEvent.create({ data: {
      programAssignmentId: assignment.id,
      actorId: session.user.id,
      type: displacedSource ? "DAYS_SWAPPED" : "DAY_MOVED",
      metadata: { weekNumber: payload.weekNumber, sourceDayNumber: payload.sourceDayNumber, fromDayNumber: sourceCurrentDay, targetDayNumber, mode: payload.mode, displacedSource: displacedSource || null },
    } });
  return NextResponse.json({ ok: true, swapped: Boolean(displacedSource) });
  });
}
