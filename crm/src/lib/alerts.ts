import "server-only";
import { prisma } from "@/lib/prisma";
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

  // Collapse accidental repeats (double taps, re-saves) within an hour
  const duplicate = await prisma.coachAlert.findFirst({
    where: {
      organizationId: input.organizationId,
      clientId: input.clientId,
      title,
      status: { not: "RESOLVED" },
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (duplicate) return { id: duplicate.id, duplicate: true };

  const alert = await prisma.coachAlert.create({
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

  const to = await alertRecipient(input.organizationId);
  if (to) {
    const base = process.env.APP_URL || "";
    const lines = [
      title,
      input.reason ? `Reason: ${input.reason}` : null,
      input.bodyArea ? `Area: ${input.bodyArea}` : null,
      input.painLevel != null ? `Pain level: ${input.painLevel}/10` : null,
      input.details ? `Note: ${input.details}` : null,
      input.weekNumber ? `Program week: ${input.weekNumber}` : null,
      "",
      `Review and reply: ${base}/dashboard`,
    ].filter((line): line is string => line !== null);

    const sent = await sendMail({
      to,
      subject: `${alert.severity === "URGENT" ? "[Urgent] " : ""}${title}`,
      text: lines.join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#2A2926;max-width:520px">
        <h2 style="margin:0 0 12px;font-size:18px">${title.replace(/</g, "&lt;")}</h2>
        ${lines
          .slice(1, -2)
          .map((l) => `<p style="margin:4px 0;color:#6B665E">${l.replace(/</g, "&lt;")}</p>`)
          .join("")}
        <p style="margin-top:18px"><a href="${base}/dashboard" style="background:#2A2926;color:#EEF0EA;padding:10px 18px;border-radius:999px;text-decoration:none">Open dashboard</a></p>
      </div>`,
    });
    if (sent) {
      await prisma.coachAlert.update({ where: { id: alert.id }, data: { emailedAt: new Date() } });
    }
  }

  return { id: alert.id, duplicate: false };
}
