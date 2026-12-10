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
  const assignment = await prisma.programAssignment.create({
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
  await prisma.programAssignmentEvent.create({
    data: {
      programAssignmentId: assignment.id,
      actorId: session.user.id,
      type: "ASSIGNED",
      metadata: {
        startsOn: parsed.data.startsOn,
        workoutProgramId,
        nutritionProgramId: assignment.nutritionProgramId,
        habitProgramId: assignment.habitProgramId,
        trackKey: assignment.trackKey,
        weekOffset: assignment.weekOffset,
      },
    },
  });
  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "workout_program.assigned",
      entityType: "ProgramAssignment",
      entityId: assignment.id,
    },
  });
  return NextResponse.json({ id: assignment.id }, { status: 201 });
}
