import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const taskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000).optional(),
  scheduledDate: z.string().date(),
  recurrence: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]),
  recurrenceEnd: z.union([z.string().date(), z.literal(""), z.null()]).optional(),
  assigneeId: z.union([z.string(), z.literal(""), z.null()]).optional(),
  mentionIds: z.array(z.string()).max(50).default([]),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = taskSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the task" }, { status: 400 });
  const organizationId = session.user.organizationId;
  const memberIds = [...new Set([...(parsed.data.assigneeId ? [parsed.data.assigneeId] : []), ...parsed.data.mentionIds])];
  const memberCount = memberIds.length ? await prisma.user.count({ where: { id: { in: memberIds }, organizationId, isActive: true } }) : 0;
  if (memberCount !== memberIds.length) return NextResponse.json({ error: "One or more selected teammates are unavailable" }, { status: 400 });
  const task = await prisma.task.create({ data: { organizationId, createdById: session.user.id, title: parsed.data.title, description: parsed.data.description || null, scheduledFor: new Date(`${parsed.data.scheduledDate}T12:00:00Z`), recurrence: parsed.data.recurrence, recurrenceEnd: parsed.data.recurrenceEnd ? new Date(`${parsed.data.recurrenceEnd}T12:00:00Z`) : null, assigneeId: parsed.data.assigneeId || null, mentions: { create: [...new Set(parsed.data.mentionIds)].map((userId) => ({ userId })) } }, include: { assignee: { select: { id: true, name: true } }, mentions: { include: { user: { select: { id: true, name: true } } } } } });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: "task.created", entityType: "Task", entityId: task.id } });
  return NextResponse.json(task, { status: 201 });
}
