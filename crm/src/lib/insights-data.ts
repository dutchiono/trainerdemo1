import "server-only";
import { prisma } from "@/lib/prisma";

export const DATA_PAGE_SIZE = 25;
export const DATA_SETS = {
  templates: { title: "Templates", tables: "Program → Routine / WorkoutPlanRevision", description: "Reusable workout, habit and nutrition plans. Assignments link them to athletes.", columns: ["Template", "Kind", "Status", "Weeks", "Routine groups", "Workout revisions", "Updated"] },
  assignments: { title: "Assigned plans", tables: "Client ← ProgramAssignment → Program", description: "Active and past client plans, including their linked habit and nutrition templates.", columns: ["Athlete", "Program", "Status", "Starts", "Ends", "Habits", "Nutrition", "Assigned items"] },
  customizations: { title: "Client customizations", tables: "ProgramAssignment → ProgramAssignmentOverride / AssignedRoutine / AssignedWorkoutTemplate", description: "Changes and scheduled items on the athlete’s own plan, separate from the reusable template.", columns: ["Athlete", "Program", "Category", "Changed field", "Action", "Effective", "Recorded"] },
  history: { title: "Change history", tables: "ProgramAssignment → ProgramAssignmentEvent", description: "Recorded assignment changes, not a full copy of every past template version.", columns: ["Athlete", "Program", "Event", "Recorded"] },
  "check-ins": { title: "Check-ins", tables: "Client → CheckIn", description: "Submitted and reviewed check-ins. Open the athlete’s record for details.", columns: ["Athlete", "Week of", "Submitted", "Review status", "Reviewed"] },
  workouts: { title: "Workout sessions", tables: "ProgramAssignment → WorkoutSession → WorkoutExerciseResult", description: "Scheduled, started and completed workouts, with counts of recorded exercise results.", columns: ["Athlete", "Program", "Workout", "Week", "Status", "Scheduled", "Completed", "Results"] },
  logs: { title: "Habit & nutrition logs", tables: "Client → DailyCoachingLog", description: "Daily entries clients have logged. Optional logs only exist when recorded.", columns: ["Athlete", "Date", "Kind", "Item", "Target", "Recorded", "Status"] },
} as const;
export type DataSet = keyof typeof DATA_SETS;
export type Variant = "overrides" | "routines" | "workout-items";
type Cell = string | number | null | { text: string; href: string };
type Row = { key: string; cells: Cell[] };

export const CUSTOM_VIEWS = {
  overrides: { title: "Overrides", columns: DATA_SETS.customizations.columns },
  routines: { title: "Assigned habits & nutrition", columns: ["Athlete", "Program", "Kind", "Scheduled group", "Program day", "Source", "Items", "State"] },
  "workout-items": { title: "Assigned workout items", columns: ["Athlete", "Program", "Workout", "Day", "Weeks", "Source", "Exercises", "State"] },
} as const;

export function canBrowseInsightsData(role: string) {
  return role === "OWNER" || role === "ADMIN";
}

const clientSelect = { id: true, firstName: true, lastName: true } as const;
const planSelect = { id: true, client: { select: clientSelect }, program: { select: { name: true } } } as const;
type Person = { id: string; firstName: string; lastName: string };
type Plan = { id: string; client: Person; program: { name: string } };
const athlete = (c: Person) => ({ text: [c.firstName, c.lastName].filter(Boolean).join(" ") || "Athlete", href: `/clients/${c.id}` });
const linkedPlan = (p: Plan) => ({ text: p.program.name, href: `/clients/${p.client.id}/programs/${p.id}` });
const date = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const time = (d: Date | null) => d?.toISOString().slice(0, 16).replace("T", " ") ?? null;

export async function browseInsightsData(actor: { role: string; organizationId: string }, dataset: DataSet, variant: Variant, page: number) {
  if (!canBrowseInsightsData(actor.role) || !actor.organizationId) throw new Error("Forbidden");
  const { organizationId } = actor;
  const planWhere = { program: { organizationId }, client: { organizationId } };
  const assignmentScope = { programAssignment: planWhere };
  const clientScope = { client: { organizationId } };
  const pageArgs = { take: DATA_PAGE_SIZE + 1, skip: (page - 1) * DATA_PAGE_SIZE };
  let rows: Row[];

  switch (dataset) {
    case "templates":
      rows = (await prisma.program.findMany({
        ...pageArgs, where: { organizationId }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: { id: true, name: true, kind: true, status: true, durationWeeks: true, updatedAt: true,
          _count: { select: { routines: true, workoutRevisions: true } } },
      })).map((v) => ({ key: v.id, cells: [v.name, v.kind, v.status, v.durationWeeks, v._count.routines, v._count.workoutRevisions, time(v.updatedAt)] }));
      break;
    case "assignments":
      rows = (await prisma.programAssignment.findMany({
        ...pageArgs, where: planWhere, orderBy: [{ startsOn: "desc" }, { id: "desc" }],
        select: { ...planSelect, status: true, startsOn: true, endsOn: true,
          nutritionProgram: { select: { organizationId: true, name: true } }, habitProgram: { select: { organizationId: true, name: true } },
          _count: { select: { assignedRoutines: true, assignedWorkoutTemplates: true } } },
      })).map((v) => ({ key: v.id, cells: [athlete(v.client), linkedPlan(v), v.status, date(v.startsOn), date(v.endsOn),
        v.habitProgram?.organizationId === organizationId ? v.habitProgram.name : null,
        v.nutritionProgram?.organizationId === organizationId ? v.nutritionProgram.name : null,
        v._count.assignedRoutines + v._count.assignedWorkoutTemplates] }));
      break;
    case "customizations":
      if (variant === "routines") {
        rows = (await prisma.assignedRoutine.findMany({
          ...pageArgs, where: assignmentScope, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          select: { id: true, programAssignment: { select: planSelect }, type: true, name: true, dayOffset: true,
            sourceRoutineId: true, active: true, _count: { select: { items: true } } },
        })).map((v) => ({ key: v.id, cells: [athlete(v.programAssignment.client), linkedPlan(v.programAssignment), v.type, v.name,
          v.dayOffset + 1, v.sourceRoutineId ? "Template-linked" : "No template link", v._count.items, v.active ? "Active" : "Inactive"] }));
      } else if (variant === "workout-items") {
        rows = (await prisma.assignedWorkoutTemplate.findMany({
          ...pageArgs, where: assignmentScope, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          select: { id: true, programAssignment: { select: planSelect }, name: true, dayLabel: true, startWeek: true, endWeek: true,
            sourceTemplateId: true, active: true, _count: { select: { exercises: true } } },
        })).map((v) => ({ key: v.id, cells: [athlete(v.programAssignment.client), linkedPlan(v.programAssignment), v.name, v.dayLabel,
          `${v.startWeek}–${v.endWeek}`, v.sourceTemplateId ? "Template-linked" : "No template link", v._count.exercises, v.active ? "Active" : "Inactive"] }));
      } else {
        rows = (await prisma.programAssignmentOverride.findMany({
          ...pageArgs, where: assignmentScope, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true, programAssignment: { select: planSelect }, category: true, field: true, action: true, weekNumber: true, effectiveOn: true, createdAt: true },
        })).map((v) => ({ key: v.id, cells: [athlete(v.programAssignment.client), linkedPlan(v.programAssignment), v.category, v.field,
          v.action, date(v.effectiveOn) ?? (v.weekNumber === null ? null : `Week ${v.weekNumber}`), time(v.createdAt)] }));
      }
      break;
    case "history":
      rows = (await prisma.programAssignmentEvent.findMany({
        ...pageArgs, where: assignmentScope, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, programAssignment: { select: planSelect }, type: true, createdAt: true },
      })).map((v) => ({ key: v.id, cells: [athlete(v.programAssignment.client), linkedPlan(v.programAssignment), v.type, time(v.createdAt)] }));
      break;
    case "check-ins":
      rows = (await prisma.checkIn.findMany({
        ...pageArgs, where: clientScope, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        select: { id: true, client: { select: clientSelect }, weekOf: true, submittedAt: true, reviewedAt: true },
      })).map((v) => ({ key: v.id, cells: [athlete(v.client), date(v.weekOf), time(v.submittedAt), v.reviewedAt ? "Reviewed" : "Awaiting review", time(v.reviewedAt)] }));
      break;
    case "workouts":
      rows = (await prisma.workoutSession.findMany({
        ...pageArgs, where: assignmentScope, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, programAssignment: { select: planSelect }, weekNumber: true, status: true, scheduledFor: true, completedAt: true,
          assignedWorkoutTemplate: { select: { name: true, programAssignmentId: true } },
          workoutTemplate: { select: { name: true, revision: { select: { program: { select: { organizationId: true } } } } } },
          _count: { select: { results: true } } },
      })).map((v) => ({ key: v.id, cells: [athlete(v.programAssignment.client), linkedPlan(v.programAssignment),
        v.assignedWorkoutTemplate?.programAssignmentId === v.programAssignment.id ? v.assignedWorkoutTemplate.name
          : v.workoutTemplate?.revision.program.organizationId === organizationId ? v.workoutTemplate.name : null,
        v.weekNumber, v.status, time(v.scheduledFor), time(v.completedAt), v._count.results] }));
      break;
    case "logs":
      rows = (await prisma.dailyCoachingLog.findMany({
        ...pageArgs, where: clientScope, orderBy: [{ dayKey: "desc" }, { id: "desc" }],
        select: { id: true, client: { select: clientSelect }, dayKey: true, kind: true, title: true, target: true, actual: true, status: true },
      })).map((v) => ({ key: v.id.toString(), cells: [athlete(v.client), v.dayKey, v.kind, v.title, v.target, v.actual, v.status] }));
      break;
  }

  return { rows: rows.slice(0, DATA_PAGE_SIZE), hasMore: rows.length > DATA_PAGE_SIZE };
}
