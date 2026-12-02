import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  scheduledDate: z.string().date().optional(),
  recurrence: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]).optional(),
  recurrenceEnd: z.union([z.string().date(), z.literal(""), z.null()]).optional(),
  assigneeId: z.union([z.string(), z.literal(""), z.null()]).optional(),
  mentionIds: z.array(z.string()).max(50).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the task" }, { status: 400 });
  const { taskId } = await context.params;
  const organizationId = session.user.organizationId;
  const existing = await prisma.task.findFirst({ where: { id: taskId, organizationId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });
  const memberIds = [...new Set([...(parsed.data.assigneeId ? [parsed.data.assigneeId] : []), ...(parsed.data.mentionIds || [])])];
  const memberCount = memberIds.length ? await prisma.user.count({ where: { id: { in: memberIds }, organizationId, isActive: true } }) : 0;
  if (memberCount !== memberIds.length) return NextResponse.json({ error: "One or more selected teammates are unavailable" }, { status: 400 });
  const data = parsed.data;
  const task = await prisma.$transaction(async (tx) => {
    if (data.mentionIds) {
      await tx.taskMention.deleteMany({ where: { taskId } });
      if (data.mentionIds.length) await tx.taskMention.createMany({ data: [...new Set(data.mentionIds)].map((userId) => ({ taskId, userId })) });
    }
    return tx.task.update({ where: { id: taskId }, data: { ...(data.title !== undefined ? { title: data.title } : {}), ...(data.description !== undefined ? { description: data.description || null } : {}), ...(data.scheduledDate ? { scheduledFor: new Date(`${data.scheduledDate}T12:00:00Z`) } : {}), ...(data.recurrence ? { recurrence: data.recurrence } : {}), ...(data.recurrenceEnd !== undefined ? { recurrenceEnd: data.recurrenceEnd ? new Date(`${data.recurrenceEnd}T12:00:00Z`) : null } : {}), ...(data.assigneeId !== undefined ? { assigneeId: data.assigneeId || null } : {}), ...(data.status ? { status: data.status } : {}) }, include: { assignee: { select: { id: true, name: true } }, mentions: { include: { user: { select: { id: true, name: true } } } } } });
  });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: data.scheduledDate ? "task.rescheduled" : "task.updated", entityType: "Task", entityId: task.id } });
  return NextResponse.json(task);
}

export async function DELETE(_request: Request, context: { params: Promise<{ taskId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { taskId } = await context.params;
  const result = await prisma.task.deleteMany({ where: { id: taskId, organizationId: session.user.organizationId } });
  if (!result.count) return NextResponse.json({ error: "Task not found" }, { status: 404 });
  await prisma.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "task.deleted", entityType: "Task", entityId: taskId } });
  return new NextResponse(null, { status: 204 });
}
