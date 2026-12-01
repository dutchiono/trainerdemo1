import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { agreementKeys, checkInKeys } from "@/data/onboarding-template";

const schema = z.object({
  coachCommitments: z.array(z.string().trim().min(1).max(1000)).min(1).max(20),
  athleteCommitments: z.array(z.object({ key: z.enum(agreementKeys), label: z.string().trim().min(1).max(1000) })).length(agreementKeys.length),
  checkInPrompts: z.array(z.object({ key: z.enum(checkInKeys), title: z.string().trim().min(1).max(240), hint: z.string().trim().max(500) })).length(checkInKeys.length),
});

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN", "TRAINER"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the onboarding setup" }, { status: 400 });
  if (parsed.data.checkInPrompts[0]?.key !== "averageWeight") return NextResponse.json({ error: "Average weight must remain the first check-in question" }, { status: 400 });
  const organizationId = session.user.organizationId;
  await prisma.onboardingTemplate.upsert({ where: { organizationId }, update: { content: parsed.data, version: { increment: 1 } }, create: { organizationId, content: parsed.data } });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: "onboarding_template.updated", entityType: "Organization", entityId: organizationId } });
  return NextResponse.json({ ok: true });
}
