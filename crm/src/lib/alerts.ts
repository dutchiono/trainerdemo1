import "server-only";
import { prisma } from "@/lib/prisma";
import { lockOptionalCoachingData } from "@/lib/optional-coaching-data";
import { sendMail } from "@/lib/mailer";

export type NewAlert = {
  organizationId: string;
  clientId: string;
  type: "EXERCISE_SUBSTITUTED" | "INJURY_PAIN" | "CANNOT_PERFORM" | "FEEDBACK";
  workoutTemplateId?: string | null;
  weekNumber?: number | null;
  originalMovement?: string | null;
  substitutedMovement?: string | null;
  bodyArea?: string | null;
  painLevel?: number | null;
  reason?: string | null;
  details?: string | null;
};

async function alertRecipient(organizationId: string): Promise<string | null> {
  if (process.env.TRAINER_ALERT_EMAIL) return process.env.TRAINER_ALERT_EMAIL;
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { email: true },
  });
  if (org?.email) return org.email;
  const owner = await prisma.user.findFirst({
    where: { organizationId, isActive: true, role: { in: ["OWNER", "ADMIN", "TRAINER"] } },
    orderBy: { createdAt: "asc" },
    select: { email: true },
  });
  return owner?.email ?? null;
}

function buildTitle(name: string, a: NewAlert) {
  switch (a.type) {
    case "EXERCISE_SUBSTITUTED":
      return `${name} changed ${a.originalMovement || "an exercise"} to ${a.substitutedMovement || "another movement"}`;
    case "INJURY_PAIN":
      return `${name} reported pain${a.bodyArea ? ` in ${a.bodyArea.toLowerCase()}` : ""}${a.originalMovement ? ` during ${a.originalMovement}` : ""}`;
    case "CANNOT_PERFORM":
      return `${name} cannot perform ${a.originalMovement || "a movement"}`;
    default:
      return `${name} left feedback${a.originalMovement ? ` on ${a.originalMovement}` : ""}`;
  }
}

function severityFor(a: NewAlert): "INFO" | "WARNING" | "URGENT" {
  if (a.type === "INJURY_PAIN") return (a.painLevel ?? 0) >= 7 ? "URGENT" : "WARNING";
  if (a.type === "CANNOT_PERFORM") return "WARNING";
  if (a.type === "EXERCISE_SUBSTITUTED" && /pain|injur/i.test(a.reason || "")) return "WARNING";
  return "INFO";
}

export async function createCoachAlert(input: NewAlert) {
  const client = await prisma.client.findFirst({
    where: { id: input.clientId, organizationId: input.organizationId },
    select: { firstName: true, lastName: true },
  });
  if (!client) return null;

  const name = `${client.firstName} ${client.lastName}`.trim();
  const title = buildTitle(name, input);

  const alert = await prisma.$transaction(async (tx) => {
    if (!await lockOptionalCoachingData(tx, input.clientId)) return null;
    // Collapse accidental repeats (double taps, re-saves) within an hour
    const duplicate = await tx.coachAlert.findFirst({
      where: {
        organizationId: input.organizationId,
        clientId: input.clientId,
        title,
        status: { not: "RESOLVED" },
        createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (duplicate) return { id: duplicate.id, duplicate: true as const };

    const alert = await tx.coachAlert.create({
      data: {
        organizationId: input.organizationId,
        clientId: input.clientId,
        workoutTemplateId: input.workoutTemplateId ?? null,
        weekNumber: input.weekNumber ?? null,
        type: input.type,
        severity: severityFor(input),
        title,
        details: input.details?.trim() || null,
        originalMovement: input.originalMovement ?? null,
        substitutedMovement: input.substitutedMovement ?? null,
        bodyArea: input.bodyArea ?? null,
        painLevel: input.painLevel ?? null,
        reason: input.reason ?? null,
      },
    });

    return { id: alert.id, duplicate: false as const };
  });
  if (!alert || alert.duplicate) return alert;

  const to = await alertRecipient(input.organizationId);
  if (to) {
    const base = process.env.APP_URL || "";
    // Do not send customer names, health details, notes, or pain levels to email.
    const headline = "New coaching report";
    const link = `${base}/dashboard`;
    const sent = await sendMail({
      to,
      subject: headline,
      text: `A new coaching report is available. Sign in to review it: ${link}`,
      html: `<p>A new coaching report is available.</p><p><a href="${link}">Sign in to review it</a></p>`,
    });
    if (sent) {
      await prisma.coachAlert.update({ where: { id: alert.id }, data: { emailedAt: new Date() } });
    }
  }

  return { id: alert.id, duplicate: false };
}
