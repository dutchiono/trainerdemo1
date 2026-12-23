import { assignedWorkoutWeek } from "@/lib/workout-sync-coverage";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isoDayOfWeek } from "@/lib/calendar-day-key";
import { zonedDateKey } from "@/lib/client-experience";
import { selectPhaseForWeek } from "@/lib/program-phases";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { assignmentDay, effectiveAssignmentSelect } from "@/lib/effective-assignments";
import { moveDayDate, ownsMovableDate, workoutStatusBlocksMove } from "@/lib/coaching-day-move";

const schema = z.object({
  assignmentId: z.string().min(1),
  weekNumber: z.number().int().min(1).max(260),
  sourceDayNumber: z.number().int().min(1).max(7),
  targetDate: z.string().date(),
  mode: z.enum(["WHOLE_DAY", "WORKOUT_ONLY"]).default("WHOLE_DAY"),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // This is an athlete calendar operation, not the coach's program editor.
  // Coach and synthetic test previews are read-only and must not impersonate.
  if (session.user.role !== "CLIENT") return NextResponse.json({ error: "Only the athlete can move days in their calendar." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the move" }, { status: 400 });
  const payload = parsed.data;
  const actor = session.user;
  try {
    return await prisma.$transaction(async(tx)=>{
      const locked = await tx.$queryRaw<{id:string}[]>`SELECT p."id" FROM "ProgramAssignment" p JOIN "Client" c ON c."id" = p."clientId" WHERE p."id" = ${payload.assignmentId} AND c."organizationId" = ${actor.organizationId} AND c."userId" = ${actor.id} FOR UPDATE OF p`;
      if (!locked.length) return NextResponse.json({ error: "Program assignment not found" }, { status: 404 });
      const assignment = await tx.programAssignment.findFirst({
        where: { id: payload.assignmentId, program: { organizationId: actor.organizationId }, client: { organizationId: actor.organizationId, userId: actor.id } },
        include: {
          client: { select: { id:true, organization: { select: { timezone: true } } } },
          assignedWorkoutTemplates: true,
          coachingDayMoves: { where: { weekNumber: payload.weekNumber } },
          workoutSessions: { where: { weekNumber: payload.weekNumber }, include: { _count: { select: { results:true } } } },
          program: { include: { workoutRevisions: { where: { active: true }, include: { templates: true } } } },
          nutritionProgram:{select:{durationWeeks:true}}, habitProgram:{select:{durationWeeks:true}},
        },
      });
      if (!assignment || !assignment.workoutEnabled) return NextResponse.json({ error: "Program assignment not found" }, { status: 404 });
      // Lock in the same order as workout logging (assignment then athlete).
      await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id" = ${assignment.clientId} FOR UPDATE`;
      const identities = await tx.programAssignment.findMany({where:{clientId:assignment.clientId},select:effectiveAssignmentSelect});
      const today = zonedDateKey(new Date(), assignment.client.organization.timezone);
      const dateFor = (day:number) => moveDayDate(assignment,payload.weekNumber,day);
      const targetDayNumber = isoDayOfWeek(payload.targetDate);
      if (dateFor(targetDayNumber) !== payload.targetDate) return NextResponse.json({ error: "Move or swap within the selected program week" }, { status: 400 });
      const owns = (date:string) => ownsMovableDate(identities,assignment.id,date,today);
      if (!owns(payload.targetDate)) return NextResponse.json({ error: "Choose a current or future day within this assigned workout program." }, { status: 409 });

      const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
      const revisions: Array<{ trackKey: string; startWeek: number; endWeek: number; templates: Array<{ id: string; scheduledDays: number[] }> }> = snapshot?.workout?.workoutRevisions || assignment.program.workoutRevisions;
      const revision = assignment.assignedWorkoutTemplates.length ? assignedWorkoutWeek(assignment.assignedWorkoutTemplates,assignment.trackKey,payload.weekNumber) : selectPhaseForWeek(revisions, assignment.trackKey, payload.weekNumber);
      if (!revision) return NextResponse.json({ error: "No active phase for this week" }, { status: 409 });
      const programDays = [...new Set(revision.templates.flatMap((template) => template.scheduledDays))];
      if (!programDays.includes(payload.sourceDayNumber)) return NextResponse.json({ error: "That program day has no workout to move" }, { status: 409 });
      const priorMove = (source:number) => assignment.coachingDayMoves.find(item=>item.sourceDayNumber===source);
      const currentDate = (source:number) => priorMove(source) ? assignmentDay(priorMove(source)!.scheduledFor) : dateFor(source);
      const sourceDate = currentDate(payload.sourceDayNumber);
      if (dateFor(isoDayOfWeek(sourceDate))!==sourceDate) return NextResponse.json({error:"This move belongs to a different calendar week. Ask your coach to check the schedule."},{status:409});
      if (!owns(sourceDate)) return NextResponse.json({ error: "Past or superseded coaching days cannot be moved." }, { status: 409 });
      if (sourceDate === payload.targetDate) return NextResponse.json({ ok: true });
      const displaced = programDays.filter(source=>source!==payload.sourceDayNumber && currentDate(source)===payload.targetDate);
      if (displaced.length>1 || programDays.some(source=>source!==payload.sourceDayNumber && currentDate(source)===sourceDate))
        return NextResponse.json({ error: "This day has overlapping moves. Ask your coach to check the schedule." }, { status: 409 });
      const displacedSource = displaced[0];
      const sourceDays = [payload.sourceDayNumber,...(displacedSource!==undefined ? [displacedSource] : [])];
      const protectedTemplates = revision.templates.filter(t=>t.scheduledDays.some(day=>sourceDays.includes(day)));
      if (assignment.workoutSessions.some(s=>protectedTemplates.some(t=>t.id===(s.assignedWorkoutTemplateId||s.workoutTemplateId) && (s.sourceDayNumber==null || sourceDays.includes(s.sourceDayNumber))) && (workoutStatusBlocksMove(s.status) || s._count.results>0 || s.startedAt || s.completedAt)))
        return NextResponse.json({ error: "Logged, completed, or in-progress workouts cannot be moved or swapped." }, { status: 409 });
      const routineDates = new Set<string>();
      for (const source of sourceDays) {
        const previous = priorMove(source);
        const oldRoutineDate = previous?.mode === "WHOLE_DAY" ? assignmentDay(previous.scheduledFor) : dateFor(source);
        const target = source === payload.sourceDayNumber ? payload.targetDate : sourceDate;
        const newRoutineDate = payload.mode === "WHOLE_DAY" ? target : dateFor(source);
        if (newRoutineDate===oldRoutineDate) continue;
        // Changing a whole-day move must not send its routines back to a past date.
        if (oldRoutineDate<today || newRoutineDate<today)
          return NextResponse.json({error:"A routine from that coaching day is already in the past. Keep the existing move."},{status:409});
        routineDates.add(oldRoutineDate);routineDates.add(newRoutineDate);
      }
      if (routineDates.size && await tx.dailyCoachingLog.findFirst({where:{clientId:assignment.clientId,assignmentId:assignment.id,dayKey:{in:[...routineDates]},itemKey:{startsWith:"routine:"}},select:{id:true}}))
        return NextResponse.json({error:"Logged habits or nutrition routines cannot be moved or swapped. Use workout only if the routines stay on their existing dates."},{status:409});

      const putMove = async (source:number, date:string) => {
        const scheduledFor = new Date(date+"T12:00:00Z");
        await tx.coachingDayMove.upsert({
          where:{programAssignmentId_weekNumber_sourceDayNumber:{programAssignmentId:assignment.id,weekNumber:payload.weekNumber,sourceDayNumber:source}},
          create:{programAssignmentId:assignment.id,weekNumber:payload.weekNumber,sourceDayNumber:source,scheduledFor,mode:payload.mode,movedById:actor.id},
          update:{scheduledFor,mode:payload.mode,movedById:actor.id},
        });
      };
      await putMove(payload.sourceDayNumber,payload.targetDate);
      if (displacedSource!==undefined) await putMove(displacedSource,sourceDate);
      await tx.programAssignmentEvent.create({ data: {
        programAssignmentId: assignment.id, actorId: actor.id,
        type: displacedSource!==undefined ? "DAYS_SWAPPED" : "DAY_MOVED",
        metadata: { weekNumber: payload.weekNumber, sourceDayNumber: payload.sourceDayNumber, fromDayNumber: isoDayOfWeek(sourceDate), targetDayNumber, mode: payload.mode, displacedSource: displacedSource ?? null },
      } });
      return NextResponse.json({ ok: true, swapped: displacedSource!==undefined });
    },{isolationLevel:"Serializable"});
  } catch(error) {
    if(error && typeof error==="object" && "code" in error && error.code==="P2034") return NextResponse.json({error:"The calendar changed while moving this day. Refresh and try again."},{status:409});
    throw error;
  }
}
