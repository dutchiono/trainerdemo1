import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const goalSchema = z.object({
  horizon: z.enum(["FIRST_28_DAYS", "MEDIUM_TERM", "LONG_TERM"]),
  title: z.string().trim().min(1).max(240),
  measurement: z.string().trim().max(500).optional(),
  targetDate: z.union([z.string().date(), z.literal("")]).optional(),
  sortOrder: z.number().int().min(0).max(100),
});

const onboardingSchema = z.object({
  clientId: z.string().min(1),
  agreement: z.object({
    communicationAcknowledged: z.literal(true),
    checkInScheduleAcknowledged: z.literal(true),
    photoConsistencyAcknowledged: z.literal(true),
    officeHoursAcknowledged: z.literal(true),
    replyStructureAcknowledged: z.literal(true),
    acknowledgedName: z.string().trim().min(2).max(120),
    questions: z.string().trim().max(2000).optional(),
  }),
  weekly: z.object({
    weekOf: z.string().date(),
    averageWeight: z.number().min(0).max(1500),
    weekReflection: z.string().trim().min(1).max(4000),
    trainingWins: z.string().trim().min(1).max(3000),
    lifeWins: z.string().trim().min(1).max(3000),
    habitsSupported: z.string().trim().min(1).max(3000),
    habitsSuppressed: z.string().trim().min(1).max(3000),
    painLevel: z.number().int().min(1).max(10),
    painReflection: z.string().trim().max(3000).optional(),
    hungerLevel: z.number().int().min(1).max(5),
    waterOunces: z.number().int().min(0).max(500),
    totalSleepHours: z.number().min(0).max(168),
    selfImage: z.string().trim().min(1).max(4000),
    internalDialogue: z.string().trim().min(1).max(4000),
    directionReflection: z.string().trim().min(1).max(4000),
  }),
  goals: z.array(goalSchema).min(3).max(30),
});

async function permittedClient(user: { id: string; organizationId: string; role: string }, requestedClientId: string) {
  return prisma.client.findFirst({
    where: user.role === "CLIENT"
      ? { id: requestedClientId, organizationId: user.organizationId, userId: user.id }
      : { id: requestedClientId, organizationId: user.organizationId },
    select: { id: true },
  });
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const clientId = new URL(request.url).searchParams.get("clientId");
  if (!clientId || !(await permittedClient(session.user, clientId))) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  const [agreement, latestCheckIn, checkInHistory, goals] = await Promise.all([
    prisma.onboardingAgreement.findUnique({ where: { clientId } }),
    prisma.checkIn.findFirst({ where: { clientId, weekOf: { not: null } }, orderBy: { submittedAt: "desc" } }),
    prisma.checkIn.findMany({ where: { clientId, weekOf: { not: null } }, orderBy: { weekOf: "desc" }, take: 52 }),
    prisma.athleteGoal.findMany({ where: { clientId, status: "ACTIVE" }, orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }] }),
  ]);

  return NextResponse.json({
    agreement,
    weekly: latestCheckIn ? { ...latestCheckIn, sleepHours: latestCheckIn.sleepHours?.toString() ?? null, averageWeight: latestCheckIn.averageWeight?.toString() ?? null } : null,
    checkInHistory: checkInHistory.map((item) => ({ ...item, sleepHours: item.sleepHours?.toString() ?? null, averageWeight: item.averageWeight?.toString() ?? null })),
    goals,
  });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = onboardingSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Complete every onboarding section" }, { status: 400 });
  if (!(await permittedClient(session.user, parsed.data.clientId))) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  const { clientId, agreement, weekly, goals } = parsed.data;
  const submittedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.onboardingAgreement.upsert({
      where: { clientId },
      update: { ...agreement, acknowledgedAt: submittedAt },
      create: { clientId, ...agreement, acknowledgedAt: submittedAt },
    });
    const checkInValues = {
        clientId,
        submittedAt,
        weekOf: new Date(`${weekly.weekOf}T12:00:00Z`),
        averageWeight: weekly.averageWeight,
        weekReflection: weekly.weekReflection,
        trainingWins: weekly.trainingWins,
        lifeWins: weekly.lifeWins,
        habitsSupported: weekly.habitsSupported,
        habitsSuppressed: weekly.habitsSuppressed,
        painLevel: weekly.painLevel,
        painReflection: weekly.painReflection || null,
        hungerLevel: weekly.hungerLevel,
        waterOunces: weekly.waterOunces,
        sleepHours: weekly.totalSleepHours,
        selfImage: weekly.selfImage,
        internalDialogue: weekly.internalDialogue,
        directionReflection: weekly.directionReflection,
    };
    const existingCheckIn = await tx.checkIn.findFirst({ where: { clientId, weekOf: checkInValues.weekOf }, orderBy: { submittedAt: "desc" }, select: { id: true } });
    if (existingCheckIn) await tx.checkIn.update({ where: { id: existingCheckIn.id }, data: checkInValues });
    else await tx.checkIn.create({ data: checkInValues });
    await tx.athleteGoal.updateMany({ where: { clientId, status: "ACTIVE" }, data: { status: "ARCHIVED" } });
    await tx.athleteGoal.createMany({
      data: goals.map((goal) => ({
        clientId,
        horizon: goal.horizon,
        title: goal.title,
        measurement: goal.measurement || null,
        targetDate: goal.targetDate ? new Date(`${goal.targetDate}T12:00:00Z`) : null,
        sortOrder: goal.sortOrder,
      })),
    });
    await tx.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "onboarding.submitted", entityType: "Client", entityId: clientId } });
  });

  return NextResponse.json({ ok: true, submittedAt }, { status: 201 });
}
