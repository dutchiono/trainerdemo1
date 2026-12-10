import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a program name").max(120),
  description: z.string().trim().max(2000).optional(),
  durationWeeks: z.number().int().min(1).max(260),
  sourceProgramId: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the program details" }, { status: 400 });

  const payload = parsed.data;
  const source = payload.sourceProgramId ? await prisma.program.findFirst({
    where: { id: payload.sourceProgramId, organizationId: session.user.organizationId },
    include: { routines: { include: { items: { orderBy: { sortOrder: "asc" } } } }, workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, orderBy: [{ trackKey: "asc" }, { startWeek: "asc" }] } },
  }) : null;
  if (payload.sourceProgramId && !source) return NextResponse.json({ error: "Source program not found" }, { status: 404 });
  const program = await prisma.$transaction(async (tx) => {
    const created = await tx.program.create({ data: {
      organizationId: session.user.organizationId,
      createdById: session.user.id,
      name: payload.name,
      kind: "WORKOUT",
      description: payload.description || null,
      durationWeeks: source?.durationWeeks || payload.durationWeeks,
      nutritionDefaults: source?.nutritionDefaults ?? undefined,
      status: "DRAFT",
    } });
    if (source) {
      for (const routine of source.routines) await tx.routine.create({ data: { organizationId: session.user.organizationId, programId: created.id, name: routine.name, dayOffset: routine.dayOffset, notes: routine.notes, items: { create: routine.items.map((item) => ({ type: item.type, title: item.title, target: item.target, instructions: item.instructions, mediaUrl: item.mediaUrl, sortOrder: item.sortOrder })) } } });
    }
    if (source?.workoutRevisions.length) {
      for (const revision of source.workoutRevisions) {
        await tx.workoutPlanRevision.create({ data: {
          programId: created.id,
          revisionKey: `copy:${revision.id}`,
          phaseName: revision.phaseName,
          phaseOverview: revision.phaseOverview,
          phaseGoal: revision.phaseGoal,
          phaseStage: revision.phaseStage,
          startWeek: revision.startWeek,
          endWeek: revision.endWeek,
          trackKey: revision.trackKey,
          active: true,
          templates: { create: revision.templates.map((template) => ({
            name: template.name,
            dayLabel: template.dayLabel,
            scheduledDays: template.scheduledDays,
            sessionFocus: template.sessionFocus,
            bodyFocus: template.bodyFocus,
            purpose: template.purpose,
            sortOrder: template.sortOrder,
            exercises: { create: template.exercises.map((exercise) => ({
              movement: exercise.movement,
              sets: exercise.sets,
              reps: exercise.reps,
              target: exercise.target,
              intensity: exercise.intensity,
              intensityDescription: exercise.intensityDescription,
              rest: exercise.rest,
              cues: exercise.cues,
              intent: exercise.intent,
              videoUrl: exercise.videoUrl,
              weekOverrides: exercise.weekOverrides ?? undefined,
              sortOrder: exercise.sortOrder,
            })) },
          })) },
        } });
      }
    } else {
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
    }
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
