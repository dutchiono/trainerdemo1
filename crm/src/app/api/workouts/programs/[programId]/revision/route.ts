import { createHash } from "node:crypto";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const optionalText = (max: number) => z.string().trim().max(max).optional();
const exerciseOverride = z.object({ movement: optionalText(160), sets: optionalText(40), reps: optionalText(80), target: optionalText(80), intensity: optionalText(80), intensityDescription: optionalText(500), rest: optionalText(80), cues: optionalText(2000), intent: optionalText(2000), videoUrl: optionalText(500) });
const exercise = z.object({ movement: z.string().trim().min(1).max(160), sets: optionalText(40), reps: optionalText(80), target: optionalText(80), intensity: optionalText(80), intensityDescription: optionalText(500), rest: optionalText(80), cues: optionalText(2000), intent: optionalText(2000), videoUrl: optionalText(500), weekOverrides: z.record(z.string().regex(/^\d+$/), exerciseOverride).optional() });
const workout = z.object({ name: z.string().trim().min(1).max(160), dayLabel: z.string().trim().min(1).max(80), scheduledDays: z.array(z.number().int().min(1).max(7)).min(1).max(7), sessionFocus: z.string().trim().min(1).max(80), bodyFocus: optionalText(160), purpose: optionalText(500), exercises: z.array(exercise).min(1).max(100) });
const schema = z.object({ revisionId: z.string().optional(), name: z.string().trim().min(1).max(120), description: optionalText(2000), durationWeeks: z.number().int().min(1).max(260), phaseName: z.string().trim().min(1).max(120), phaseOverview: optionalText(2000), phaseGoal: optionalText(2000), phaseStage: z.enum(["START", "MIDDLE", "END", "CUSTOM"]), startWeek: z.number().int().min(1).max(260), endWeek: z.number().int().min(1).max(260), trackKey: z.string().trim().min(1).max(80), workouts: z.array(workout).min(1).max(30) }).refine((value) => value.endWeek >= value.startWeek && value.endWeek <= value.durationWeeks, { message: "Phase weeks must fit inside the program", path: ["endWeek"] });

export async function POST(request: Request, context: { params: Promise<{ programId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the workout program" }, { status: 400 });
  const { programId } = await context.params;
  const program = await prisma.program.findFirst({ where: { id: programId, organizationId: session.user.organizationId }, include: { workoutRevisions: true } });
  if (!program) return NextResponse.json({ error: "Program not found" }, { status: 404 });
  const payload = parsed.data;
  const revisionKey = `manual:${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}`;
  const current = payload.revisionId
    ? program.workoutRevisions.find((item) => item.id === payload.revisionId)
    : undefined;
  if (payload.revisionId && !current) return NextResponse.json({ error: "Phase not found" }, { status: 404 });
  const result = await prisma.$transaction(async (tx) => {
    await tx.program.update({ where: { id: program.id }, data: { name: payload.name, description: payload.description || null, durationWeeks: payload.durationWeeks, status: "ACTIVE" } });
    await tx.workoutPlanRevision.updateMany({
      where: {
        programId: program.id,
        active: true,
        ...(current
          ? { id: current.id }
          : { trackKey: payload.trackKey, startWeek: payload.startWeek, endWeek: payload.endWeek }),
      },
      data: { active: false },
    });
    const existing = await tx.workoutPlanRevision.findUnique({ where: { programId_revisionKey: { programId: program.id, revisionKey } } });
    if (existing) return tx.workoutPlanRevision.update({ where: { id: existing.id }, data: { active: true } });
    return tx.workoutPlanRevision.create({ data: {
      programId: program.id,
      revisionKey,
      phaseName: payload.phaseName,
      phaseOverview: payload.phaseOverview || null,
      phaseGoal: payload.phaseGoal || null,
      phaseStage: payload.phaseStage,
      startWeek: payload.startWeek,
      endWeek: payload.endWeek,
      trackKey: payload.trackKey,
      sourceSheetId: current?.sourceSheetId,
      sourceRange: current?.sourceRange,
      active: true,
      templates: { create: payload.workouts.map((template, templateIndex) => ({ name: template.name, dayLabel: template.dayLabel, scheduledDays: [...new Set(template.scheduledDays)].sort(), sessionFocus: template.sessionFocus, bodyFocus: template.bodyFocus || null, purpose: template.purpose || null, sortOrder: templateIndex, exercises: { create: template.exercises.map((item, itemIndex) => ({ ...item, sets: item.sets || null, reps: item.reps || null, target: item.target || null, intensity: item.intensity || null, intensityDescription: item.intensityDescription || null, rest: item.rest || null, cues: item.cues || null, intent: item.intent || null, videoUrl: item.videoUrl || null, weekOverrides: item.weekOverrides || undefined, sortOrder: itemIndex })) } })) },
    } });
  });
  await prisma.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "workout_program.revised", entityType: "WorkoutPlanRevision", entityId: result.id, metadata: { programId: program.id, revisionKey } } });
  return NextResponse.json({ id: result.id, revisionKey });
}
