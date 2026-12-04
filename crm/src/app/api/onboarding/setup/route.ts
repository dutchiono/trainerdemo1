import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { agreementKeys, checkInKeys, defaultOnboardingBilling } from "@/data/onboarding-template";

const billingSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["assigned_or_select", "assigned_only", "select_plan"]),
  allowYearlyToggle: z.boolean(),
  defaultServiceIds: z.array(z.string().min(1)).max(50),
  programServiceMap: z.record(z.string(), z.array(z.string().min(1)).max(50)),
  heading: z.string().trim().min(1).max(160),
  description: z.string().trim().max(500),
});

const schema = z.object({
  coachCommitments: z.array(z.string().trim().min(1).max(1000)).min(1).max(20),
  athleteCommitments: z
    .array(z.object({ key: z.enum(agreementKeys), label: z.string().trim().min(1).max(1000) }))
    .length(agreementKeys.length),
  checkInPrompts: z
    .array(
      z.object({
        key: z.enum(checkInKeys),
        title: z.string().trim().min(1).max(240),
        hint: z.string().trim().max(500),
      }),
    )
    .length(checkInKeys.length),
  billing: billingSchema.optional(),
});

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN", "TRAINER"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the onboarding setup" },
      { status: 400 },
    );
  }
  if (parsed.data.checkInPrompts[0]?.key !== "averageWeight") {
    return NextResponse.json(
      { error: "Average weight must remain the first check-in question" },
      { status: 400 },
    );
  }
  const organizationId = session.user.organizationId;
  const payload = {
    ...parsed.data,
    billing: parsed.data.billing ?? defaultOnboardingBilling,
  };
  await prisma.onboardingTemplate.upsert({
    where: { organizationId },
    update: { content: payload, version: { increment: 1 } },
    create: { organizationId, content: payload },
  });
  await prisma.auditEvent.create({
    data: {
      organizationId,
      actorId: session.user.id,
      action: "onboarding_template.updated",
      entityType: "Organization",
      entityId: organizationId,
      metadata: {
        billingEnabled: payload.billing.enabled,
        billingMode: payload.billing.mode,
      },
    },
  });
  return NextResponse.json({ ok: true });
}
