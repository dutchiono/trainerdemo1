import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  category: z.enum(["WORKOUT", "NUTRITION", "HABIT"]),
  entity: z.enum(["SESSION", "EXERCISE", "ROUTINE", "ITEM"]),
  action: z.enum(["ADD", "UPDATE", "REMOVE", "MOVE"]),
  targetId: z.string().optional(),
  parentId: z.string().optional(),
  direction: z.enum(["UP", "DOWN"]).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the structural change" }, { status: 400 });
  const { assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({ where: { id: assignmentId, program: { organizationId: session.user.organizationId } }, select: { id: true } });
  if (!assignment) return NextResponse.json({ error: "Client program not found" }, { status: 404 });
  const input = parsed.data;
  let entityId = input.targetId || null;
  let before: unknown = null;
  const data = input.data || {};

  await prisma.$transaction(async (tx) => {
    if (input.action === "ADD" && input.entity === "SESSION") {
      const count = await tx.assignedWorkoutTemplate.count({ where: { programAssignmentId: assignment.id, active: true } });
      const created = await tx.assignedWorkoutTemplate.create({ data: { programAssignmentId: assignment.id, phaseName: String(data.phaseName || "Client phase"), phaseStage: String(data.phaseStage || "CUSTOM"), startWeek: Number(data.startWeek || 1), endWeek: Number(data.endWeek || data.startWeek || 1), trackKey: String(data.trackKey || "STANDARD"), name: String(data.name || "New session"), dayLabel: String(data.dayLabel || "Day"), scheduledDays: [Number(data.dayNumber || 1)], sessionFocus: String(data.sessionFocus || "Practice"), bodyFocus: typeof data.bodyFocus === "string" ? data.bodyFocus : null, purpose: typeof data.purpose === "string" ? data.purpose : null, sortOrder: count } }); entityId = created.id;
    } else if (input.action === "ADD" && input.entity === "EXERCISE" && input.parentId) {
      const parent = await tx.assignedWorkoutTemplate.findFirst({ where: { id: input.parentId, programAssignmentId: assignment.id, active: true }, select: { id: true, _count: { select: { exercises: { where: { active: true } } } } } });
      if (!parent) throw new Error("Session not found");
      const movement = String(data.movement || "New exercise");
      const libraryEntry = await tx.exerciseLibraryEntry.findFirst({ where: { organizationId: session.user.organizationId, name: movement, active: true }, orderBy: { sortOrder: "asc" } });
      const created = await tx.assignedWorkoutExercise.create({ data: { assignedTemplateId: parent.id, movement, sets: typeof data.sets === "string" ? data.sets : null, reps: typeof data.reps === "string" ? data.reps : null, target: typeof data.target === "string" && data.target ? data.target : libraryEntry?.defaultTarget || null, intensity: typeof data.intensity === "string" && data.intensity ? data.intensity : libraryEntry?.defaultIntensity || null, rest: typeof data.rest === "string" && data.rest ? data.rest : libraryEntry?.defaultRest || null, cues: typeof data.cues === "string" && data.cues ? data.cues : libraryEntry?.cues || null, intent: typeof data.intent === "string" && data.intent ? data.intent : libraryEntry?.intent || null, videoUrl: typeof data.videoUrl === "string" && data.videoUrl ? data.videoUrl : libraryEntry?.videoUrl || null, sortOrder: parent._count.exercises } }); entityId = created.id;
    } else if (input.action === "ADD" && input.entity === "ROUTINE") {
      const type = input.category === "NUTRITION" ? "NUTRITION" : "HABIT";
      const count = await tx.assignedRoutine.count({ where: { programAssignmentId: assignment.id, type, active: true } });
      const created = await tx.assignedRoutine.create({ data: { programAssignmentId: assignment.id, type, name: String(data.name || `${type === "NUTRITION" ? "Nutrition" : "Habit"} day`), dayOffset: Number(data.dayOffset || 0), sortOrder: count } }); entityId = created.id;
    } else if (input.action === "ADD" && input.entity === "ITEM" && input.parentId) {
      const parent = await tx.assignedRoutine.findFirst({ where: { id: input.parentId, programAssignmentId: assignment.id, active: true }, select: { id: true, _count: { select: { items: { where: { active: true } } } } } });
      if (!parent) throw new Error("Program day not found");
      const created = await tx.assignedRoutineItem.create({ data: { assignedRoutineId: parent.id, title: String(data.title || "New item"), target: typeof data.target === "string" ? data.target : null, instructions: typeof data.instructions === "string" ? data.instructions : null, sortOrder: parent._count.items } }); entityId = created.id;
    } else if (input.action === "UPDATE" && input.targetId) {
      if (input.entity === "SESSION") {
        before = await tx.assignedWorkoutTemplate.findFirst({ where: { id: input.targetId, programAssignmentId: assignment.id, active: true } });
        if (!before) throw new Error("Session not found");
        await tx.assignedWorkoutTemplate.update({ where: { id: input.targetId }, data: { name: typeof data.name === "string" ? data.name : undefined, dayLabel: typeof data.dayLabel === "string" ? data.dayLabel : undefined, scheduledDays: data.dayNumber ? [Number(data.dayNumber)] : undefined, startWeek: data.startWeek ? Number(data.startWeek) : undefined, endWeek: data.endWeek ? Number(data.endWeek) : undefined } });
      }
      if (input.entity === "EXERCISE") {
        const existing = await tx.assignedWorkoutExercise.findFirst({ where: { id: input.targetId, active: true, assignedTemplate: { programAssignmentId: assignment.id } } });
        before = existing;
        if (!existing) throw new Error("Exercise not found");
        const movement = typeof data.movement === "string" ? data.movement : existing.movement;
        const libraryEntry = movement !== existing.movement ? await tx.exerciseLibraryEntry.findFirst({ where: { organizationId: session.user.organizationId, name: movement, active: true }, orderBy: { sortOrder: "asc" } }) : null;
        await tx.assignedWorkoutExercise.update({ where: { id: input.targetId }, data: { movement, sets: typeof data.sets === "string" ? data.sets || null : undefined, reps: typeof data.reps === "string" ? data.reps || null : undefined, ...(libraryEntry ? { target: libraryEntry.defaultTarget, intensity: libraryEntry.defaultIntensity, rest: libraryEntry.defaultRest, cues: libraryEntry.cues, intent: libraryEntry.intent, videoUrl: libraryEntry.videoUrl } : {}) } });
      }
      if (input.entity === "ROUTINE") {
        before = await tx.assignedRoutine.findFirst({ where: { id: input.targetId, programAssignmentId: assignment.id, active: true } });
        if (!before) throw new Error("Program day not found");
        await tx.assignedRoutine.update({ where: { id: input.targetId }, data: { name: typeof data.name === "string" ? data.name : undefined, dayOffset: data.dayOffset !== undefined ? Number(data.dayOffset) : undefined } });
      }
      if (input.entity === "ITEM") {
        before = await tx.assignedRoutineItem.findFirst({ where: { id: input.targetId, active: true, assignedRoutine: { programAssignmentId: assignment.id } } });
        if (!before) throw new Error("Program item not found");
        await tx.assignedRoutineItem.update({ where: { id: input.targetId }, data: { title: typeof data.title === "string" ? data.title : undefined, target: typeof data.target === "string" ? data.target || null : undefined } });
      }
    } else if (input.action === "REMOVE" && input.targetId) {
      if (input.entity === "SESSION") { before = await tx.assignedWorkoutTemplate.findFirst({ where: { id: input.targetId, programAssignmentId: assignment.id } }); await tx.assignedWorkoutTemplate.updateMany({ where: { id: input.targetId, programAssignmentId: assignment.id }, data: { active: false } }); }
      if (input.entity === "EXERCISE") { before = await tx.assignedWorkoutExercise.findFirst({ where: { id: input.targetId, assignedTemplate: { programAssignmentId: assignment.id } } }); await tx.assignedWorkoutExercise.updateMany({ where: { id: input.targetId, assignedTemplate: { programAssignmentId: assignment.id } }, data: { active: false } }); }
      if (input.entity === "ROUTINE") { before = await tx.assignedRoutine.findFirst({ where: { id: input.targetId, programAssignmentId: assignment.id } }); await tx.assignedRoutine.updateMany({ where: { id: input.targetId, programAssignmentId: assignment.id }, data: { active: false } }); }
      if (input.entity === "ITEM") { before = await tx.assignedRoutineItem.findFirst({ where: { id: input.targetId, assignedRoutine: { programAssignmentId: assignment.id } } }); await tx.assignedRoutineItem.updateMany({ where: { id: input.targetId, assignedRoutine: { programAssignmentId: assignment.id } }, data: { active: false } }); }
    } else if (input.action === "MOVE" && input.targetId && input.direction) {
      if (input.entity === "SESSION") {
        const items = await tx.assignedWorkoutTemplate.findMany({ where: { programAssignmentId: assignment.id, active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true } });
        const pair = movePair(items, input.targetId, input.direction);
        if (pair) { await tx.assignedWorkoutTemplate.update({ where: { id: pair[0].id }, data: { sortOrder: pair[1].sortOrder } }); await tx.assignedWorkoutTemplate.update({ where: { id: pair[1].id }, data: { sortOrder: pair[0].sortOrder } }); }
      }
      if (input.entity === "EXERCISE") {
        const item = await tx.assignedWorkoutExercise.findFirst({ where: { id: input.targetId, active: true, assignedTemplate: { programAssignmentId: assignment.id } }, select: { assignedTemplateId: true } });
        if (item) { const items = await tx.assignedWorkoutExercise.findMany({ where: { assignedTemplateId: item.assignedTemplateId, active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true } }); const pair = movePair(items, input.targetId, input.direction); if (pair) { await tx.assignedWorkoutExercise.update({ where: { id: pair[0].id }, data: { sortOrder: pair[1].sortOrder } }); await tx.assignedWorkoutExercise.update({ where: { id: pair[1].id }, data: { sortOrder: pair[0].sortOrder } }); } }
      }
      if (input.entity === "ROUTINE") {
        const type = input.category === "NUTRITION" ? "NUTRITION" : "HABIT";
        const items = await tx.assignedRoutine.findMany({ where: { programAssignmentId: assignment.id, type, active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true } });
        const pair = movePair(items, input.targetId, input.direction);
        if (pair) { await tx.assignedRoutine.update({ where: { id: pair[0].id }, data: { sortOrder: pair[1].sortOrder } }); await tx.assignedRoutine.update({ where: { id: pair[1].id }, data: { sortOrder: pair[0].sortOrder } }); }
      }
      if (input.entity === "ITEM") {
        const item = await tx.assignedRoutineItem.findFirst({ where: { id: input.targetId, active: true, assignedRoutine: { programAssignmentId: assignment.id } }, select: { assignedRoutineId: true } });
        if (item) { const items = await tx.assignedRoutineItem.findMany({ where: { assignedRoutineId: item.assignedRoutineId, active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true } }); const pair = movePair(items, input.targetId, input.direction); if (pair) { await tx.assignedRoutineItem.update({ where: { id: pair[0].id }, data: { sortOrder: pair[1].sortOrder } }); await tx.assignedRoutineItem.update({ where: { id: pair[1].id }, data: { sortOrder: pair[0].sortOrder } }); } }
      }
    } else throw new Error("Incomplete structural change");
    const metadata = JSON.parse(JSON.stringify({ category: input.category, entity: input.entity, entityId, parentId: input.parentId || null, direction: input.direction || null, before, data }));
    await tx.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, actorId: session.user.id, type: `STRUCTURE_${input.action}`, metadata } });
  });
  return NextResponse.json({ ok: true, id: entityId });
}

function movePair(items: { id: string; sortOrder: number }[], targetId: string, direction: "UP" | "DOWN") {
  const index = items.findIndex((item: { id: string }) => item.id === targetId);
  const next = direction === "UP" ? index - 1 : index + 1;
  if (index < 0 || next < 0 || next >= items.length) return null;
  return [items[index], items[next]] as const;
}
