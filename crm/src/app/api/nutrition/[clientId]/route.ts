import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { getCoachNutritionSummary } from "@/lib/client-experience";
import { calculatedNutritionTargets, nutritionFields } from "@/lib/template-nutrition-targets";
import { lockOptionalCoachingData, optionalCoachingDataEnabled, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";

const optionalNumber = z.union([z.number().finite().min(0).max(100000), z.null()]).optional();
const schema = z.object({
  weightLb: z.number().positive().max(1000),
  heightIn: z.number().positive().max(120),
  age: z.number().int().min(13).max(120),
  sex: z.enum(["MALE", "FEMALE"]),
  activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "HIGH"]),
  goal: z.enum(["FAT_LOSS", "RECOMP", "MAINTENANCE", "STRENGTH_GAIN"]),
  trainingDaysPerWeek: z.number().int().min(0).max(7),
  coachOverride: z.boolean(),
  personalFields: z.array(z.enum(nutritionFields)).max(nutritionFields.length).optional(),
  caloriesTarget: optionalNumber,
  proteinGrams: optionalNumber,
  carbsGrams: optionalNumber,
  fatGrams: optionalNumber,
  waterOunces: optionalNumber,
  schedule: z.array(z.string().trim().min(1).max(300)).max(20),
  notes: z.string().trim().max(5000),
});

export async function PUT(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the nutrition plan" }, { status: 400 });
  const { clientId } = await context.params;
  const client = await prisma.client.findFirst({ where: { id: clientId, organizationId: session.user.organizationId }, select: { id: true, optionalCoachingDataOptInAt: true, organization: { select: { timezone: true } } } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  if (!optionalCoachingDataEnabled(client)) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });

  const value = parsed.data;
  const calculated = calculatedNutritionTargets(value);
  // Older installed clients still send the all-or-none flag. New clients
  // specify exactly which fields they personalize. Null means inherit only
  // for a partially personalized plan; calculated fallback remains available.
  const personalFields = new Set(value.personalFields ?? (value.coachOverride ? nutritionFields : []));
  if (value.personalFields?.some(field => value[field] == null)) return NextResponse.json({ error: "Enter a value for every personal target." }, { status: 400 });
  const targets = Object.fromEntries(nutritionFields.map(field => [field,
    personalFields.size === 0 ? calculated[field] : personalFields.has(field) ? Math.round(value[field] ?? calculated[field]) : null,
  ])) as Record<typeof nutritionFields[number], number | null>;
  const data = {
    weightLb: value.weightLb,
    heightIn: value.heightIn,
    age: value.age,
    sex: value.sex,
    activityLevel: value.activityLevel,
    goal: value.goal,
    trainingDaysPerWeek: value.trainingDaysPerWeek,
    ...targets,
    schedule: value.schedule,
    notes: value.notes || null,
    coachOverride: personalFields.size > 0,
  };

  const saved = await prisma.$transaction(async (tx) => {
    if (!await lockOptionalCoachingData(tx, clientId)) return { status: "blocked" as const };
    const existing = await tx.nutritionPlan.findUnique({ where: { clientId } });
    // An old open PWA might send the previous all-or-none format. Do not
    // silently widen or remove a newer field-specific override from it.
    if (existing?.coachOverride && nutritionFields.some(field => existing[field] == null) && !value.personalFields) return { status: "stale" as const };
    const same = existing && Number(existing.weightLb) === data.weightLb && Number(existing.heightIn) === data.heightIn &&
      existing.age === data.age && existing.sex === data.sex && existing.activityLevel === data.activityLevel && existing.goal === data.goal &&
      existing.trainingDaysPerWeek === data.trainingDaysPerWeek && existing.coachOverride === data.coachOverride &&
      nutritionFields.every(field => existing[field] === data[field]) && JSON.stringify(existing.schedule ?? []) === JSON.stringify(data.schedule) &&
      (existing.notes ?? null) === data.notes;
    if (same && existing) return { status: "saved" as const, plan: existing };
    const current = await tx.nutritionPlan.upsert({ where: { clientId }, create: { clientId, ...data }, update: data });
    await tx.nutritionPlanHistory.create({ data: { clientId, ...data, createdById: session.user.id } });
    await tx.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "nutrition_plan.revised", entityType: "NutritionPlan", entityId: current.id, metadata: { clientId } } });
    return { status: "saved" as const, plan: current };
  });
  if (saved.status === "blocked") return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  if (saved.status === "stale") return NextResponse.json({ error: "Refresh the trainer app before editing these personal targets." }, { status: 409 });
  const plan = saved.plan;
  let matchesEffective: boolean | null = null;
  let effectiveTargets: Awaited<ReturnType<typeof getCoachNutritionSummary>>["targets"] | undefined;
  try {
    const effective = await getCoachNutritionSummary({ organizationId: session.user.organizationId, clientId, timezone: client.organization.timezone, personal: plan });
    effectiveTargets = effective.targets;
    matchesEffective = [...personalFields].every(field => effective.targets[field] === targets[field]);
  } catch {
    // The revision is committed; do not report a failed write because readback failed.
  }
  return NextResponse.json({ ...targets, effectiveTargets, matchesEffective, updatedAt: plan.updatedAt.toISOString() });
}
