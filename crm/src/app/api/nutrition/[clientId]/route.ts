import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { calculateMacros } from "@/lib/nutrition";
import { getCoachNutritionSummary } from "@/lib/client-experience";
import { nutritionFields } from "@/lib/template-nutrition-targets";
import { lockOptionalCoachingData, optionalCoachingDataEnabled, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";

const optionalNumber = z.union([z.number(), z.null()]).optional();
const schema = z.object({
  weightLb: z.number().positive().max(1000),
  heightIn: z.number().positive().max(120),
  age: z.number().int().min(13).max(120),
  sex: z.enum(["MALE", "FEMALE"]),
  activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "HIGH"]),
  goal: z.enum(["FAT_LOSS", "RECOMP", "MAINTENANCE", "STRENGTH_GAIN"]),
  trainingDaysPerWeek: z.number().int().min(0).max(7),
  coachOverride: z.boolean(),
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
  const calculated = calculateMacros({ weightLb: value.weightLb, heightIn: value.heightIn, age: value.age, sex: value.sex, activityLevel: value.activityLevel, goal: value.goal });
  const targets = value.coachOverride
    ? {
        caloriesTarget: Math.round(value.caloriesTarget ?? calculated.calories),
        proteinGrams: Math.round(value.proteinGrams ?? calculated.protein),
        carbsGrams: Math.round(value.carbsGrams ?? calculated.carbs),
        fatGrams: Math.round(value.fatGrams ?? calculated.fat),
        waterOunces: Math.round(value.waterOunces ?? calculated.water),
      }
    : { caloriesTarget: calculated.calories, proteinGrams: calculated.protein, carbsGrams: calculated.carbs, fatGrams: calculated.fat, waterOunces: calculated.water };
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
    coachOverride: value.coachOverride,
  };

  const plan = await prisma.$transaction(async (tx) => {
    if (!await lockOptionalCoachingData(tx, clientId)) return null;
    const current = await tx.nutritionPlan.upsert({ where: { clientId }, create: { clientId, ...data }, update: data });
    await tx.nutritionPlanHistory.create({ data: { clientId, ...data, createdById: session.user.id } });
    return current;
  });
  if (!plan) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  await prisma.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "nutrition_plan.revised", entityType: "NutritionPlan", entityId: plan.id, metadata: { clientId } } });
  let matchesEffective: boolean | null = null;
  try {
    const effective = await getCoachNutritionSummary({ organizationId: session.user.organizationId, clientId, timezone: client.organization.timezone, personal: plan });
    matchesEffective = nutritionFields.every(field => effective.targets[field] === targets[field]);
  } catch {
    // The revision is committed; do not report a failed write because readback failed.
  }
  return NextResponse.json({ ...targets, matchesEffective, updatedAt: plan.updatedAt.toISOString() });
}
