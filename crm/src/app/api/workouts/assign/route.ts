import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z
  .object({
    clientId: z.string().min(1),
    workoutProgramId: z.string().optional(),
    nutritionProgramId: z.string().optional(),
    habitProgramId: z.string().optional(),
    programId: z.string().optional(),
    startsOn: z.string().date(),
    trackKey: z.string().trim().min(1).max(80).default("STANDARD"),
    weekOffset: z.coerce.number().int().min(0).max(259).default(0),
  })
  .superRefine((value, ctx) => {
    if (
      !value.workoutProgramId &&
      !value.nutritionProgramId &&
      !value.habitProgramId &&
      !value.programId
    )
      ctx.addIssue({ code: "custom", message: "Select at least one template" });
  });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT")
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success)
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Select a client, at least one template, and a start date",
      },
      { status: 400 },
    );
  const organizationId = session.user.organizationId;
  const templateIds = [
    ...new Set(
      [
        parsed.data.workoutProgramId || parsed.data.programId,
        parsed.data.nutritionProgramId,
        parsed.data.habitProgramId,
      ].filter((item): item is string => Boolean(item)),
    ),
  ];
  const [client, templates] = await Promise.all([
    prisma.client.findFirst({
      where: { id: parsed.data.clientId, organizationId },
      select: { id: true },
    }),
    prisma.program.findMany({
      where: { id: { in: templateIds }, organizationId, status: "ACTIVE" },
      include: {
        routines: {
          include: { items: { orderBy: { sortOrder: "asc" } } },
          orderBy: { dayOffset: "asc" },
        },
        workoutRevisions: {
          where: { active: true },
          include: {
            templates: {
              include: { exercises: { orderBy: { sortOrder: "asc" } } },
              orderBy: { sortOrder: "asc" },
            },
          },
          orderBy: [{ startWeek: "asc" }, { importedAt: "desc" }],
        },
      },
    }),
  ]);
  if (!client || templates.length !== templateIds.length)
    return NextResponse.json(
      { error: "Client or template not found" },
      { status: 404 },
    );
  const selectedKinds = [
    [parsed.data.workoutProgramId || parsed.data.programId, "WORKOUT"],
    [parsed.data.nutritionProgramId, "NUTRITION"],
    [parsed.data.habitProgramId, "HABIT"],
  ] as const;
  const kindById = new Map(templates.map((template) => [template.id, template.kind]));
  if (selectedKinds.some(([id, kind]) => id && kindById.get(id) !== kind))
    return NextResponse.json(
      { error: "One or more templates were selected from the wrong editor" },
      { status: 400 },
    );
  const workoutProgramId =
    parsed.data.workoutProgramId || parsed.data.programId || null;
  const primaryProgramId =
    workoutProgramId ||
    parsed.data.nutritionProgramId ||
    parsed.data.habitProgramId!;
  const templateById = new Map(
    templates.map((template) => [template.id, template]),
  );
  const snapshot = JSON.parse(
    JSON.stringify({
      version: 1,
      workout: workoutProgramId ? templateById.get(workoutProgramId) : null,
      nutrition: parsed.data.nutritionProgramId
        ? templateById.get(parsed.data.nutritionProgramId)
        : null,
      habits: parsed.data.habitProgramId
        ? templateById.get(parsed.data.habitProgramId)
        : null,
    }),
  );
  const assignment = await prisma.$transaction(async (tx) => {
    const createdAssignment = await tx.programAssignment.create({
    data: {
      clientId: client.id,
      programId: primaryProgramId,
      workoutEnabled: Boolean(workoutProgramId),
      nutritionProgramId: parsed.data.nutritionProgramId || null,
      habitProgramId: parsed.data.habitProgramId || null,
      templateSnapshot: snapshot,
      assignedById: session.user.id,
      startsOn: new Date(`${parsed.data.startsOn}T12:00:00Z`),
      trackKey: parsed.data.trackKey.toUpperCase().replace(/[^A-Z0-9_-]/g, "_"),
      weekOffset: parsed.data.weekOffset,
    },
  });
  const workoutSource = workoutProgramId ? templateById.get(workoutProgramId) : null;
  for (const revision of workoutSource?.workoutRevisions || []) {
    for (const template of revision.templates) {
      await tx.assignedWorkoutTemplate.create({ data: { programAssignmentId: createdAssignment.id, sourceTemplateId: template.id, phaseName: revision.phaseName, phaseOverview: revision.phaseOverview, phaseGoal: revision.phaseGoal, phaseStage: revision.phaseStage, startWeek: revision.startWeek, endWeek: revision.endWeek, trackKey: revision.trackKey, name: template.name, dayLabel: template.dayLabel, scheduledDays: template.scheduledDays, sessionFocus: template.sessionFocus, bodyFocus: template.bodyFocus, purpose: template.purpose, sortOrder: template.sortOrder, exercises: { create: template.exercises.map((exercise) => ({ sourceExerciseId: exercise.id, movement: exercise.movement, sets: exercise.sets, reps: exercise.reps, target: exercise.target, intensity: exercise.intensity, intensityDescription: exercise.intensityDescription, rest: exercise.rest, cues: exercise.cues, intent: exercise.intent, videoUrl: exercise.videoUrl, weekOverrides: exercise.weekOverrides ?? undefined, sortOrder: exercise.sortOrder })) } } });
    }
  }
  for (const [type, sourceId] of [["NUTRITION", parsed.data.nutritionProgramId], ["HABIT", parsed.data.habitProgramId]] as const) {
    const source = sourceId ? templateById.get(sourceId) : null;
    for (const [sortOrder, routine] of (source?.routines || []).entries()) {
      const items = routine.items.filter((item) => item.type === type);
      if (!items.length) continue;
      await tx.assignedRoutine.create({ data: { programAssignmentId: createdAssignment.id, sourceRoutineId: routine.id, type, name: routine.name, dayOffset: routine.dayOffset, sortOrder, items: { create: items.map((item) => ({ sourceItemId: item.id, title: item.title, target: item.target, instructions: item.instructions, mediaUrl: item.mediaUrl, sortOrder: item.sortOrder })) } } });
    }
  }
  await tx.programAssignmentEvent.create({
    data: {
      programAssignmentId: createdAssignment.id,
      actorId: session.user.id,
      type: "ASSIGNED",
      metadata: {
        startsOn: parsed.data.startsOn,
        workoutProgramId,
        nutritionProgramId: createdAssignment.nutritionProgramId,
        habitProgramId: createdAssignment.habitProgramId,
        trackKey: createdAssignment.trackKey,
        weekOffset: createdAssignment.weekOffset,
      },
    },
  });
  await tx.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "workout_program.assigned",
      entityType: "ProgramAssignment",
      entityId: createdAssignment.id,
    },
  });
  return createdAssignment;
  });
  return NextResponse.json({ id: assignment.id }, { status: 201 });
}
