import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { lockOptionalCoachingData, optionalCoachingDataEnabled, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";

const weeklySchema = z.object({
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
});

async function permittedClient(user: { id: string; organizationId: string; role: string }, requestedClientId: string) {
  return prisma.client.findFirst({ where: user.role === "CLIENT" ? { id: requestedClientId, organizationId: user.organizationId, userId: user.id } : { id: requestedClientId, organizationId: user.organizationId }, select: { id: true, optionalCoachingDataOptInAt: true } });
}

const responseRecord = (record: { sleepHours: unknown; averageWeight: unknown; [key: string]: unknown }) => ({ ...record, sleepHours: record.sleepHours == null ? null : Number(record.sleepHours), averageWeight: record.averageWeight == null ? null : Number(record.averageWeight) });

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const search = new URL(request.url).searchParams;
  const clientId = search.get("clientId");
  const weekOf = search.get("weekOf");
  if (!clientId || !(await permittedClient(session.user, clientId))) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  const [record, history] = await Promise.all([
    weekOf ? prisma.checkIn.findFirst({ where: { clientId, weekOf: new Date(`${weekOf}T12:00:00Z`) }, orderBy: { submittedAt: "desc" } }) : Promise.resolve(null),
    prisma.checkIn.findMany({ where: { clientId, weekOf: { not: null } }, orderBy: { weekOf: "desc" }, take: 52 }),
  ]);
  return NextResponse.json({ record: record ? responseRecord(record) : null, history: history.map(responseRecord) });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const parsed = z.object({ clientId: z.string().min(1), weekly: weeklySchema }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Complete every weekly check-in question" }, { status: 400 });
  const client = await permittedClient(session.user, parsed.data.clientId);
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  if (!optionalCoachingDataEnabled(client)) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  const { clientId, weekly } = parsed.data;
  const weekOf = new Date(`${weekly.weekOf}T12:00:00Z`);
  const values = { submittedAt: new Date(), weekOf, averageWeight: weekly.averageWeight, weekReflection: weekly.weekReflection, trainingWins: weekly.trainingWins, lifeWins: weekly.lifeWins, habitsSupported: weekly.habitsSupported, habitsSuppressed: weekly.habitsSuppressed, painLevel: weekly.painLevel, painReflection: weekly.painReflection || null, hungerLevel: weekly.hungerLevel, waterOunces: weekly.waterOunces, sleepHours: weekly.totalSleepHours, selfImage: weekly.selfImage, internalDialogue: weekly.internalDialogue, directionReflection: weekly.directionReflection, reviewedAt: null, reviewedById: null };
  const saved = await prisma.$transaction(async (tx) => {
    if (!await lockOptionalCoachingData(tx, clientId)) return null;
    const existing = await tx.checkIn.findFirst({ where: { clientId, weekOf }, orderBy: { submittedAt: "desc" }, select: { id: true } });
    const record = existing ? await tx.checkIn.update({ where: { id: existing.id }, data: values }) : await tx.checkIn.create({ data: { clientId, ...values } });
    await tx.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: existing ? "check_in.updated" : "check_in.submitted", entityType: "CheckIn", entityId: record.id, metadata: { clientId, weekOf: weekly.weekOf } } });
    return { record, updated: Boolean(existing) };
  });
  if (!saved) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  return NextResponse.json({ record: responseRecord(saved.record) }, { status: saved.updated ? 200 : 201 });
}
