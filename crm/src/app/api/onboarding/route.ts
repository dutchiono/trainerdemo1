import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { lockOptionalCoachingData, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";
import { assignmentPillars, effectivePillar, effectiveAssignmentSelect } from "@/lib/effective-assignments";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { zonedDateKey } from "@/lib/client-experience";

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
  goals: z.array(goalSchema).max(30),
});

async function permittedClient(
  user: { id: string; organizationId: string; role: string },
  requestedClientId: string,
) {
  return prisma.client.findFirst({
    where:
      user.role === "CLIENT"
        ? { id: requestedClientId, organizationId: user.organizationId, userId: user.id }
        : { id: requestedClientId, organizationId: user.organizationId },
    select: { id: true, optionalCoachingDataOptInAt: true, organization:{select:{timezone:true}} },
  });
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const clientId = new URL(request.url).searchParams.get("clientId");
  const client = clientId ? await permittedClient(session.user,clientId) : null;
  if (!clientId || !client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const today=zonedDateKey(new Date(),client.organization.timezone);
  const [agreement, latestCheckIn, checkInHistory, goals, assignments, subscriptions, openInvoices] =
    await Promise.all([
      prisma.onboardingAgreement.findUnique({ where: { clientId } }),
      prisma.checkIn.findFirst({
        where: { clientId, weekOf: { not: null } },
        orderBy: { submittedAt: "desc" },
      }),
      prisma.checkIn.findMany({
        where: { clientId, weekOf: { not: null } },
        orderBy: { weekOf: "desc" },
        take: 52,
      }),
      prisma.athleteGoal.findMany({
        where: { clientId, status: "ACTIVE" },
        orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }],
      }),
      prisma.programAssignment.findMany({
        where: { clientId, startsOn:{lte:new Date(today+"T23:59:59Z")} },
        select: {...effectiveAssignmentSelect,program:{select:{id:true,name:true,durationWeeks:true}},nutritionProgram:{select:{id:true,name:true,durationWeeks:true}},habitProgram:{select:{id:true,name:true,durationWeeks:true}}},
      }),
      prisma.subscription.findMany({
        where: { clientId, status: { in: ["ACTIVE", "INCOMPLETE", "PAST_DUE"] } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.invoice.findMany({
        where: { clientId, status: { in: ["OPEN", "PARTIAL", "PAST_DUE"] } },
        include: { lineItems: { orderBy: { sortOrder: "asc" } } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

  const sources=assignmentPillars.flatMap(pillar=>{
    const row=effectivePillar(assignments,pillar,today);
    if(!row)return [];
    const snapshot=parseAssignmentSnapshot(row.templateSnapshot);
    const source=pillar==="WORKOUT"?snapshot?.workout||row.program:pillar==="NUTRITION"?snapshot?.nutrition||row.nutritionProgram:snapshot?.habits||row.habitProgram;
    return source?[{id:source.id,name:source.name}]:[];
  });
  return NextResponse.json({
    agreement,
    weekly: latestCheckIn
      ? {
          ...latestCheckIn,
          sleepHours: latestCheckIn.sleepHours?.toString() ?? null,
          averageWeight: latestCheckIn.averageWeight?.toString() ?? null,
        }
      : null,
    checkInHistory: checkInHistory.map((item) => ({
      ...item,
      sleepHours: item.sleepHours?.toString() ?? null,
      averageWeight: item.averageWeight?.toString() ?? null,
    })),
    goals,
    billingContext: {
      assignedProgram: sources.length ? { id:sources[0].id,name:sources.map(source=>source.name).join(" + ") } : null,
      activeSubscriptions: subscriptions
        .filter((s) => s.status === "ACTIVE")
        .map((s) => ({
          id: s.id,
          planName: s.planName,
          interval: s.interval,
          amountCents: s.amountCents,
          currentPeriodEnd: s.currentPeriodEnd?.toISOString() ?? null,
        })),
      pendingSubscriptions: subscriptions
        .filter((s) => s.status === "INCOMPLETE" && Boolean(s.publicToken))
        .map((s) => ({
          id: s.id,
          planName: s.planName,
          interval: s.interval,
          amountCents: s.amountCents,
          baseAmountCents: s.baseAmountCents,
          discountPercent: s.discountPercent,
          discountLabel: s.discountLabel,
          publicToken: s.publicToken!,
        })),
      openInvoices: openInvoices
        .filter((inv) => inv.totalCents - inv.amountPaidCents > 0)
        .map((inv) => ({
          id: inv.id,
          number: inv.number,
          totalCents: inv.totalCents,
          balanceCents: Math.max(0, inv.totalCents - inv.amountPaidCents),
          discountCents: inv.discountCents,
          discountLabel: inv.discountLabel,
          publicToken: inv.publicToken,
          summary: inv.lineItems.map((l) => `${l.quantity}× ${l.description}`).join(", "),
        })),
    },
  });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = onboardingSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Complete every onboarding section" },
      { status: 400 },
    );
  }
  const client = await permittedClient(session.user, parsed.data.clientId);
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const { clientId, agreement, goals } = parsed.data;
  const { questions, ...requiredAgreement } = agreement;
  const submittedAt = new Date();
  const saved = await prisma.$transaction(async (tx) => {
    const optionalAllowed = await lockOptionalCoachingData(tx, clientId);
    if (!optionalAllowed && (goals.length || questions)) return false;
    await tx.onboardingAgreement.upsert({
      where: { clientId },
      update: { ...requiredAgreement, ...(optionalAllowed ? { questions } : {}), acknowledgedAt: submittedAt },
      create: { clientId, ...requiredAgreement, ...(optionalAllowed ? { questions } : {}), acknowledgedAt: submittedAt },
    });
    if (optionalAllowed && goals.length) {
    await tx.athleteGoal.updateMany({
      where: { clientId, status: "ACTIVE" },
      data: { status: "ARCHIVED" },
    });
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
    }
    await tx.auditEvent.create({
      data: {
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        action: "onboarding.submitted",
        entityType: "Client",
        entityId: clientId,
      },
    });
    return true;
  });
  if (!saved) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });

  return NextResponse.json({ ok: true, submittedAt }, { status: 201 });
}
