import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const setLogSchema = z.object({
  set: z.number().int().min(1).max(30),
  load: z.string().trim().max(40).optional().default(""),
  reps: z.string().trim().max(40).optional().default(""),
  rpe: z.string().trim().max(20).optional().default(""),
  completed: z.boolean(),
});

const resultSchema = z.object({
  exerciseId: z.string().min(1),
  completed: z.boolean(),
  actualSets: z.string().trim().max(40).optional(),
  actualReps: z.string().trim().max(80).optional(),
  load: z.string().trim().max(80).optional(),
  rpe: z.number().min(0).max(10).nullable().optional(),
  rir: z.number().min(0).max(10).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  setLogs: z.array(setLogSchema).max(30).optional(),
});

const schema = z.object({
  assignmentId: z.string().min(1),
  templateId: z.string().min(1),
  weekNumber: z.number().int().min(1).max(52),
  status: z.enum(["IN_PROGRESS", "COMPLETED", "SKIPPED"]),
  painLevel: z.number().int().min(0).max(10).nullable().optional(),
  notes: z.string().trim().max(2000).optional(),
  results: z.array(resultSchema).max(100),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the workout log" }, { status: 400 });
  const assignment = await prisma.programAssignment.findFirst({
    where: { id: parsed.data.assignmentId, client: { organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : {}) } },
    select: { id: true, programId: true, workoutEnabled: true },
  });
  if (!assignment) return NextResponse.json({ error: "Workout assignment not found" }, { status: 404 });
  if (!assignment.workoutEnabled) return NextResponse.json({ error: "This client program has no workout component" }, { status: 400 });
  const assignedTemplate = await prisma.assignedWorkoutTemplate.findFirst({
    where: { id: parsed.data.templateId, programAssignmentId: assignment.id, active: true },
    include: { exercises: { where: { active: true }, select: { id: true } } },
  });
  const sourceTemplate = assignedTemplate
    ? null
    : await prisma.workoutTemplate.findFirst({ where: { id: parsed.data.templateId, revision: { programId: assignment.programId } }, include: { exercises: { select: { id: true } } } });
  if (!assignedTemplate && !sourceTemplate) return NextResponse.json({ error: "Workout template not found" }, { status: 404 });
  const allowedExercises = new Set((assignedTemplate?.exercises || sourceTemplate?.exercises || []).map((exercise) => exercise.id));
  if (parsed.data.results.some((result) => !allowedExercises.has(result.exerciseId))) return NextResponse.json({ error: "Workout contains an invalid exercise" }, { status: 400 });
  const now = new Date();
  const workout = await prisma.$transaction(async (tx) => {
    const currentSession = await tx.workoutSession.findFirst({
      where: {
        programAssignmentId: assignment.id,
        weekNumber: parsed.data.weekNumber,
        ...(assignedTemplate
          ? { assignedWorkoutTemplateId: assignedTemplate.id }
          : { workoutTemplateId: sourceTemplate!.id }),
      },
    });
    const sessionData = { status: parsed.data.status, painLevel: parsed.data.painLevel, notes: parsed.data.notes || null, startedAt: parsed.data.status === "IN_PROGRESS" ? now : undefined, completedAt: parsed.data.status === "COMPLETED" ? now : null };
    const current = currentSession
      ? await tx.workoutSession.update({ where: { id: currentSession.id }, data: sessionData })
      : await tx.workoutSession.create({ data: { programAssignmentId: assignment.id, workoutTemplateId: sourceTemplate?.id || null, assignedWorkoutTemplateId: assignedTemplate?.id || null, weekNumber: parsed.data.weekNumber, status: parsed.data.status, painLevel: parsed.data.painLevel, notes: parsed.data.notes || null, startedAt: parsed.data.status === "SKIPPED" ? null : now, completedAt: parsed.data.status === "COMPLETED" ? now : null } });
    for (const result of parsed.data.results) {
      const setLogsValue = result.setLogs ? (result.setLogs as Prisma.InputJsonValue) : undefined;
      const currentResult = await tx.workoutExerciseResult.findFirst({
        where: {
          workoutSessionId: current.id,
          ...(assignedTemplate
            ? { assignedWorkoutExerciseId: result.exerciseId }
            : { workoutExerciseId: result.exerciseId }),
        },
      });
      const resultData = {
          completed: result.completed,
          actualSets: result.actualSets || null,
          actualReps: result.actualReps || null,
          load: result.load || null,
          rpe: result.rpe,
          rir: result.rir,
          notes: result.notes || null,
          ...(setLogsValue !== undefined ? { setLogs: setLogsValue } : {}),
      };
      if (currentResult) {
        await tx.workoutExerciseResult.update({ where: { id: currentResult.id }, data: resultData });
      } else {
        await tx.workoutExerciseResult.create({ data: {
          workoutSessionId: current.id,
          workoutExerciseId: sourceTemplate ? result.exerciseId : null,
          assignedWorkoutExerciseId: assignedTemplate ? result.exerciseId : null,
          ...resultData,
        } });
      }
    }
    return current;
  });
  return NextResponse.json({ id: workout.id, status: workout.status });
}
