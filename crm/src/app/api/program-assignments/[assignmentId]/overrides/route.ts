import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const allowedFields = {
  WORKOUT: ["movement", "sets", "reps", "target", "intensity", "intensityDescription", "rest", "cues", "intent"],
  NUTRITION: ["caloriesTarget", "proteinGrams", "carbsGrams", "fatGrams", "waterOunces"],
  HABIT: ["title", "target", "instructions"],
} as const;

const schema = z.object({
  category: z.enum(["WORKOUT", "NUTRITION", "HABIT"]),
  targetId: z.string().min(1).nullable().optional(),
  field: z.string().min(1).max(80),
  value: z.union([z.string().max(4000), z.number(), z.boolean()]).optional(),
  action: z.enum(["SET", "RESET"]).default("SET"),
  scope: z.enum(["ASSIGNMENT", "WEEK"]).default("ASSIGNMENT"),
  weekNumber: z.number().int().min(1).max(260).nullable().optional(),
}).superRefine((value, ctx) => {
  if (!(allowedFields[value.category] as readonly string[]).includes(value.field)) ctx.addIssue({ code: "custom", message: "That field cannot be overridden" });
  if (value.action === "SET" && value.value === undefined) ctx.addIssue({ code: "custom", message: "Enter a value" });
  if (value.scope === "WEEK" && !value.weekNumber) ctx.addIssue({ code: "custom", message: "Select a week" });
});

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the override" }, { status: 400 });
  const { assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({ where: { id: assignmentId, program: { organizationId: session.user.organizationId } }, select: { id: true } });
  if (!assignment) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  const input = parsed.data;
  const latest = await prisma.programAssignmentOverride.findFirst({
    where: { programAssignmentId: assignment.id, category: input.category, targetId: input.targetId ?? null, field: input.field, scope: input.scope, weekNumber: input.scope === "WEEK" ? input.weekNumber : null },
    orderBy: [{ revision: "desc" }, { createdAt: "desc" }],
    select: { revision: true },
  });
  const override = await prisma.$transaction(async (tx) => {
    const created = await tx.programAssignmentOverride.create({ data: {
      programAssignmentId: assignment.id,
      category: input.category,
      targetId: input.targetId ?? null,
      field: input.field,
      value: input.action === "SET" ? input.value : undefined,
      action: input.action,
      scope: input.scope,
      weekNumber: input.scope === "WEEK" ? input.weekNumber : null,
      revision: (latest?.revision || 0) + 1,
      createdById: session.user.id,
    } });
    await tx.programAssignmentEvent.create({ data: {
      programAssignmentId: assignment.id,
      actorId: session.user.id,
      type: input.action === "RESET" ? "OVERRIDE_RESET" : "OVERRIDE_SET",
      metadata: { overrideId: created.id, category: input.category, targetId: input.targetId ?? null, field: input.field, scope: input.scope, weekNumber: input.scope === "WEEK" ? input.weekNumber : null },
    } });
    return created;
  });
  return NextResponse.json({ id: override.id, revision: override.revision }, { status: 201 });
}
