import { assignmentPillars, effectivePillar, effectiveAssignmentSelect } from "@/lib/effective-assignments";
import "server-only";
import { programReminderTargets } from "@/lib/reminder-push-dispatch";
import { prisma } from "@/lib/prisma";

export function canViewReminderInsights(role: string) {
  return role === "OWNER" || role === "ADMIN";
}

type Actor = { organizationId: string; role: string };
export const reminderLabels = {
  ALL: "All reminders",
  HABIT: "Habits",
  WORKOUT: "Workouts",
  CHECK_IN: "Check-ins",
  APPOINTMENT: "Appointments",
} as const;
type Category = keyof typeof reminderLabels;
type Count = { category: string; sent: number; opened: number; completed: number };
const LIMIT = 10_000;

function checkActor(actor: Actor) {
  if (!actor.organizationId || !canViewReminderInsights(actor.role)) throw new Error("Forbidden");
}

async function hasDeliveryHistory() {
  const rows = await prisma.$queryRaw<{ installed: boolean }[]>`
    SELECT to_regclass('"ReminderDelivery"') IS NOT NULL AS installed
  `;
  return rows[0]?.installed === true;
}

export async function loadReminderInsights(actor: Actor, now = new Date()) {
  checkActor(actor);
  if (!await hasDeliveryHistory()) return null;
  const since = new Date(now.valueOf() - 30 * 86_400_000);
  const rows = await prisma.$queryRaw<(Count & { sampled: number })[]>`
    WITH recent AS MATERIALIZED (
      SELECT d."id", d."createdAt", d."acceptedAt", d."openedAt", d."targets", d."userId"
      FROM "ReminderDelivery" d
      JOIN "User" u ON u."id" = d."userId" AND u."organizationId" = d."organizationId"
      WHERE d."organizationId" = ${actor.organizationId}
        AND d."createdAt" >= ${since}
        AND d."status" = 'ACCEPTED'
        AND d."acceptedAt" BETWEEN ${since} AND ${now}
      ORDER BY d."createdAt" DESC, d."id" DESC
      LIMIT ${LIMIT + 1}
    ), eligible AS MATERIALIZED (
      SELECT * FROM recent ORDER BY "createdAt" DESC NULLS LAST, "id" DESC LIMIT ${LIMIT}
    ), linked AS (
      SELECT d."id", d."openedAt", d."acceptedAt", c."id" AS client_id, t.target_json, t.target_json->>'kind' AS reason
      FROM eligible d
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(d."targets") = 'array' THEN d."targets" ELSE '[]'::jsonb END
      ) AS t(target_json)
      JOIN "Client" c ON c."id" = t.target_json->>'clientId' AND c."userId" = d."userId"
        AND c."organizationId" = ${actor.organizationId}
      WHERE t.target_json->>'kind' IN ('HABIT','WORKOUT','CHECK_IN','APPOINTMENT')
    ), evaluated AS MATERIALIZED (
      SELECT "id", reason, CASE reason
        WHEN 'HABIT' THEN EXISTS (
          SELECT 1 FROM "DailyCoachingLog" l
          WHERE l."clientId" = linked.client_id AND l."assignmentId" IS NOT DISTINCT FROM (linked.target_json->>'assignmentId')
            AND l."dayKey" = linked.target_json->>'dayKey' AND l."itemKey" = linked.target_json->>'itemKey'
            AND l."kind" = 'HABIT' AND l."status" = 'COMPLETED'
            AND l."createdAt" > linked."acceptedAt" AND l."createdAt" <= LEAST(linked."acceptedAt" + INTERVAL '7 days', ${now})
        )
        WHEN 'WORKOUT' THEN EXISTS (
          SELECT 1 FROM "WorkoutSession" s
          JOIN "ProgramAssignment" a ON a."id" = s."programAssignmentId" AND a."clientId" = linked.client_id
          WHERE a."id" = linked.target_json->>'assignmentId' AND s."weekNumber"::text = linked.target_json->>'weekNumber'
            AND (CASE WHEN linked.target_json->>'assignedTemplate' = 'true' THEN s."assignedWorkoutTemplateId"
                      WHEN linked.target_json->>'assignedTemplate' = 'false' THEN s."workoutTemplateId" END) = linked.target_json->>'templateId'
            -- Old unkeyed deliveries can only match old unattributed records.
            -- Never attribute an explicit completion to a different source day.
            AND s."sourceDayNumber"::text IS NOT DISTINCT FROM (linked.target_json->>'sourceDayNumber')
            AND s."status" = 'COMPLETED'
            AND s."completedAt" > linked."acceptedAt" AND s."completedAt" <= LEAST(linked."acceptedAt" + INTERVAL '7 days', ${now})
        )
        WHEN 'CHECK_IN' THEN EXISTS (
          SELECT 1 FROM "CheckIn" c
          JOIN "AuditEvent" ae ON ae."entityType" = 'CheckIn' AND ae."entityId" = c."id"
            AND ae."organizationId" = ${actor.organizationId} AND ae."action" = 'check_in.submitted'
          WHERE c."clientId" = linked.client_id
            AND to_char(c."weekOf", 'YYYY-MM-DD') = linked.target_json->>'weekOf'
            AND ae."createdAt" > linked."acceptedAt" AND ae."createdAt" <= LEAST(linked."acceptedAt" + INTERVAL '7 days', ${now})
        )
        ELSE FALSE END AS completed
      FROM linked
    ), grouped AS (
      SELECT e.reason AS category, COUNT(DISTINCT e."id")::int AS sent,
        COUNT(DISTINCT e."id") FILTER (WHERE d."openedAt" IS NOT NULL)::int AS opened,
        COUNT(DISTINCT e."id") FILTER (WHERE e.completed)::int AS completed
      FROM evaluated e JOIN eligible d ON d."id" = e."id" GROUP BY e.reason
    ), totals AS (
      SELECT 'ALL' AS category, COUNT(*)::int AS sent,
        COUNT(*) FILTER (WHERE "openedAt" IS NOT NULL)::int AS opened,
        (SELECT COUNT(DISTINCT "id")::int FROM evaluated WHERE completed) AS completed
      FROM eligible
    )
    SELECT *, (SELECT COUNT(*)::int FROM recent) AS sampled
    FROM (SELECT * FROM totals UNION ALL SELECT * FROM grouped) report
  `;
  const count = (key: Category) => rows.find((row) => row.category === key) ?? { category: key, sent: 0, opened: 0, completed: 0 };
  return { rows: (Object.keys(reminderLabels) as Category[]).map(count), limited: (rows[0]?.sampled ?? 0) > LIMIT };
}

export async function loadClientReminderStatus(actor: Actor, clientId: string, now = new Date(), includeDue = false) {
  checkActor(actor);
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: actor.organizationId },
    select: {
      status: true, optionalCoachingDataOptInAt: true,
      user: { select: { id: true, organizationId: true, role: true, isActive: true } },
      organization: { select: { timezone: true } },
    },
  });
  if (!client) return null;
  const user = client.user?.organizationId === actor.organizationId && client.user.role === "CLIENT" ? client.user : null;
  const history = user && await hasDeliveryHistory()
    ? await prisma.$queryRaw<{ status: string; kind: string; createdAt: Date; acceptedAt: Date | null; openedAt: Date | null }[]>`
        SELECT "status", "kind", "createdAt", "acceptedAt", "openedAt" FROM "ReminderDelivery"
        WHERE "organizationId" = ${actor.organizationId} AND "userId" = ${user.id}
        ORDER BY "createdAt" DESC, "id" DESC LIMIT 1
      `
    : [];
  const deviceCount = user ? await prisma.reminderPushDevice.count({
    where: { userId: user.id, user: { organizationId: actor.organizationId, clientProfile: { id: clientId, organizationId: actor.organizationId } } },
  }) : 0;
  const isActive = Boolean(user?.isActive && client.status === "ACTIVE");
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: client.organization.timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const nextAppointment = await prisma.calendarEvent.findFirst({
    where: { clientId, organizationId: actor.organizationId, status: "SCHEDULED", startsAt: { gt: now },
      type: { in: client.optionalCoachingDataOptInAt ? ["SESSION", "CONSULTATION", "CHECK_IN"] : ["SESSION", "CONSULTATION"] } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { startsAt: true },
  });
  const day = parts.year + "-" + parts.month + "-" + parts.day;
  const assignments = await prisma.programAssignment.findMany({
    where: { clientId, client: { organizationId: actor.organizationId }, program: { organizationId: actor.organizationId }, startsOn: { lte:new Date(day+"T23:59:59.999Z") } },
    select: effectiveAssignmentSelect,
  });
  const hasCurrentPlan = assignmentPillars.some(pillar=>Boolean(effectivePillar(assignments,pillar,day)));
  const due = includeDue && isActive && user
    ? await programReminderTargets(user.id, actor.organizationId, now).then((targets) => {
        const counts = { habits: 0, workouts: 0, checkIns: 0 };
        for (const target of targets) {
          if (target.kind === "HABIT") counts.habits++;
          if (target.kind === "WORKOUT") counts.workouts++;
          if (target.kind === "CHECK_IN") counts.checkIns++;
        }
        return counts;
      }).catch(() => null)
    : null;
  return {
    due, deviceCount, accountLinked: Boolean(user), isActive, hasCurrentPlan,
    optionalEnabled: Boolean(client.optionalCoachingDataOptInAt),
    nextAppointment: nextAppointment?.startsAt ?? null, timezone: client.organization.timezone, latest: history[0] ?? null,
  };
}
