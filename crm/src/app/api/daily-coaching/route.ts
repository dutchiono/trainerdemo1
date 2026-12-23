import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { lockOptionalCoachingData, optionalCoachingDataEnabled, optionalDataBlocked } from "@/lib/optional-coaching-data";
import { prisma } from "@/lib/prisma";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { dailyCoachingPlan, validDailyActual } from "@/lib/daily-coaching";

const input = z.object({
  dayKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itemKey: z.string().min(1).max(300),
  status: z.enum(["PENDING", "COMPLETED", "SKIPPED"]),
  actual: z.string().trim().max(200),
  expectedTarget: z.string().nullable(),
  expectedTitle: z.string(),
  expectedAssignmentId: z.string().nullable(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Trainer preview is read-only; never impersonate an athlete on a write.
  if (session.user.role !== "CLIENT") return NextResponse.json({ error: "Only the athlete can log their day." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid daily entry." }, { status: 400 });
  const { client, programData, todayKey } = await getClientWorkspaceData({ organizationId: session.user.organizationId, userId: session.user.id, role: session.user.role, previewClientId: null });
  if (!client) return NextResponse.json({ error: "Athlete not found." }, { status: 404 });
  if (!optionalCoachingDataEnabled(client)) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  const data = parsed.data;
  if (data.dayKey !== todayKey) return NextResponse.json({ error: "Your coaching day changed. Refresh before logging." }, { status: 409 });
  const item = dailyCoachingPlan(programData, client.nutritionPlan).items.find((candidate) => candidate.key === data.itemKey);
  if (!item || item.target !== data.expectedTarget || item.title !== data.expectedTitle || item.assignmentId !== data.expectedAssignmentId) return NextResponse.json({ error: "Your plan changed. Refresh before logging." }, { status: 409 });
  if (!validDailyActual(item, data.status, data.actual)) return NextResponse.json({ error: "Enter a valid actual amount, or select skipped with no amount." }, { status: 400 });
  const entry = await prisma.$transaction(async (tx) => {
    if (!await lockOptionalCoachingData(tx, client.id)) return null;
    return tx.dailyCoachingLog.create({ data: {
    clientId: client.id, dayKey: todayKey, itemKey: item.key, assignmentId: item.assignmentId, kind: item.kind, title: item.title, target: item.target, status: data.status, actual: data.actual || null,
  }, select: { status: true, actual: true, assignmentId:true, target:true } });
  });
  if (!entry) return NextResponse.json({ error: optionalDataBlocked }, { status: 403 });
  return NextResponse.json(entry);
}
