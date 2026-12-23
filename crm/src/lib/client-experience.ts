import { occurrenceSession } from "@/lib/workout-occurrence";
import { addDays, isoDayOfWeek, mondayOfWeek, assignmentWeekStart, assignmentDayDate } from "@/lib/calendar-day-key";
export { addDays, isoDayOfWeek, mondayOfWeek } from "@/lib/calendar-day-key";
import { assignedWorkoutWeek } from "@/lib/workout-sync-coverage";
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { effectiveNutritionField, findNextNutritionChange, nutritionFields, readNutritionTargets, nutritionTemplateCategory, resolvedNutritionTargets, type NutritionTargets, type PersonalNutrition } from "@/lib/template-nutrition-targets";
import { nutritionTargetsForHistoricalDay, type PersonalNutritionRevision, type LoggedNutritionTarget } from "@/lib/historical-nutrition";
import { groupHabitSchedule, type HabitScheduleGroup } from "@/lib/habit-schedule";
import { resolveAssignedRoutines } from "@/lib/assigned-routine-resolution";
import { prisma } from "@/lib/prisma";
import { resolveWeekOverride, selectPhaseForWeek } from "@/lib/program-phases";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { originalMovementAt, type WorkoutHistoryIdentity } from "@/lib/workout-history";
import { assignmentDay, assignmentPillars, effectivePillar, pillarDuration, pillarWeek, sundayBasedAssignment, includesPillar, effectiveAssignmentSelect, type AssignmentIdentity } from "@/lib/effective-assignments";

export type SetLogItem = {
  set: number;
  load: string;
  reps: string;
  rpe?: string;
  completed: boolean;
};

export type ClientExercise = {
  id: string;
  movement: string;
  sets: string | null;
  reps: string | null;
  target: string | null;
  intensity: string | null;
  intensityDescription: string | null;
  rest: string | null;
  cues: string | null;
  intent: string | null;
  videoUrl: string | null;
  section: "Warmup" | "Training";
};

type ExerciseWeekOverride = Partial<
  Pick<
    ClientExercise,
    "movement" | "sets" | "reps" | "target" | "intensity" | "intensityDescription" | "rest" | "cues" | "intent" | "videoUrl"
  >
>;

type AssignmentOverride = { category: string; targetId: string | null; field: string; value: unknown; action: string; scope: string; weekNumber: number | null };

function resolvedOverrides(items: AssignmentOverride[], category: string, weekNumber: number) {
  const values = new Map<string, unknown>();
  for (const item of items) {
    if (item.category !== category || (item.scope === "WEEK" && item.weekNumber !== weekNumber)) continue;
    const key = `${item.targetId || ""}:${item.field}`;
    if (item.action === "RESET") values.delete(key); else values.set(key, item.value);
  }
  return values;
}


export type ClientWorkoutTemplate = {
  id: string;
  name: string;
  dayLabel: string;
  scheduledDays: number[];
  sessionFocus: string;
  bodyFocus: string | null;
  purpose: string | null;
  exercises: ClientExercise[];
};

export type ClientSavedResult = {
  exerciseId: string;
  completed: boolean;
  actualSets: string;
  actualReps: string;
  plannedMovement?: string;
  load: string;
  rpe: string;
  rir: string;
  notes: string;
  setLogs: SetLogItem[];
};

export type ClientSavedSession = {
  id: string;
  templateId: string;
  weekNumber: number;
  sourceDayNumber?: number | null;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
  startedAt: string | null;
  completedAt: string | null;
  painLevel: number | null;
  notes: string;
  results: ClientSavedResult[];
};

export type ScheduledWorkout = {
  template: ClientWorkoutTemplate;
  session: ClientSavedSession | null;
  assignmentId: string;
  weekNumber: number;
  dateKey: string;
  sourceDayNumber: number;
  moveMode: "WHOLE_DAY" | "WORKOUT_ONLY";
  status: Exclude<WeekDaySlot["status"], "REST">;
};

export type WeekDaySlot = {
  dayNumber: number; // 1 = Mon .. 7 = Sun
  sourceDayNumber: number | null; // original program day before a client move
  moveMode: "WHOLE_DAY" | "WORKOUT_ONLY";
  shortDay: string; // M, T, W, T, F, S, S
  threeLetterDay: string; // MON..SUN
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  workouts: ScheduledWorkout[];
  isToday: boolean;
  isPast: boolean;
  template: ClientWorkoutTemplate | null;
  session: ClientSavedSession | null;
  status: "COMPLETED" | "IN_PROGRESS" | "SKIPPED" | "MISSED" | "TODAY" | "UPCOMING" | "REST";
};

const shortDays = ["M", "T", "W", "T", "F", "S", "S"] as const;
const threeLetterDays = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

export function zonedDateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function parseSetLogs(raw: unknown): SetLogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx) => ({
      set: typeof item.set === "number" ? item.set : idx + 1,
      load: typeof item.load === "string" ? item.load : "",
      reps: typeof item.reps === "string" ? item.reps : "",
      rpe: typeof item.rpe === "string" ? item.rpe : "",
      completed: Boolean(item.completed),
    }));
}

function classifySection(movement: string, index: number, role?: string | null): "Warmup" | "Training" {
  if (role && role.toLowerCase().includes("warm")) return "Warmup";
  if (index === 0 && /\b(warm[\s-]?up|mobility|activation|prep|pt warmup)\b/i.test(movement)) return "Warmup";
  return "Training";
}

export function computeCurrentProgramWeek(startsOn: Date, todayKey: string, durationWeeks: number) {
  const startKey = startsOn.toISOString().slice(0, 10);
  const startMon = Date.parse(`${mondayOfWeek(startKey)}T12:00:00Z`);
  const todayMon = Date.parse(`${mondayOfWeek(todayKey)}T12:00:00Z`);
  const diffWeeks = Math.floor((todayMon - startMon) / (7 * 86_400_000)) + 1;
  return Math.max(1, Math.min(durationWeeks, diffWeeks));
}

export function buildWeekSlots(args: {
  assignmentId: string;
  startsOn: Date;
  weekNumber: number;
  todayKey: string;
  templates: ClientWorkoutTemplate[];
  sessions: ClientSavedSession[];
  dayMoves?: { sourceDayNumber: number; scheduledFor: Date; mode: string }[];
  sundayBased?: boolean;
}): WeekDaySlot[] {
  const firstWeek = assignmentWeekStart(args.startsOn.toISOString().slice(0, 10),Boolean(args.sundayBased));
  const weekStart = addDays(firstWeek, (args.weekNumber - 1) * 7);

  return Array.from({ length: 7 }, (_, index) => {
    const dateKey = addDays(weekStart, index);
    const dayNumber = isoDayOfWeek(dateKey);
    const dayOfMonth = Number(dateKey.slice(8, 10));
    const isToday = dateKey === args.todayKey;
    const isPast = dateKey < args.todayKey;
    const movedDay = (sourceDayNumber: number) => {
      const move = args.dayMoves?.find((item) => item.sourceDayNumber === sourceDayNumber);
      return { targetDayNumber: move ? isoDayOfWeek(move.scheduledFor.toISOString().slice(0, 10)) : sourceDayNumber, mode: move?.mode === "WORKOUT_ONLY" ? "WORKOUT_ONLY" as const : "WHOLE_DAY" as const };
    };
    const scheduled = args.templates.flatMap((item) => item.scheduledDays.map((sourceDayNumber) => ({ item, sourceDayNumber, ...movedDay(sourceDayNumber) })));
    const seen = new Set<string>();
    const workouts = scheduled.flatMap((item): ScheduledWorkout[] => {
      const occurrenceKey = `${item.item.id}:${item.sourceDayNumber}`;
      if (item.targetDayNumber !== dayNumber || seen.has(occurrenceKey)) return [];
      seen.add(occurrenceKey);
      const session = occurrenceSession(args.sessions.filter(saved=>saved.templateId===item.item.id&&saved.weekNumber===args.weekNumber),item.item.scheduledDays,item.sourceDayNumber);
      const status: ScheduledWorkout["status"] =
        session?.status === "COMPLETED" || session?.status === "IN_PROGRESS" || session?.status === "SKIPPED"
          ? session.status : isToday ? "TODAY" : isPast ? "MISSED" : "UPCOMING";
      return [{template:item.item, session, status, assignmentId:args.assignmentId, weekNumber:args.weekNumber, dateKey, sourceDayNumber:item.sourceDayNumber, moveMode:item.mode}];
    });
    // Preserve the original first source day for daily routines/check-ins.
    const first = workouts[0];

    return {
      dayNumber,
      sourceDayNumber: first?.sourceDayNumber || null,
      moveMode: first?.moveMode || "WHOLE_DAY",
      shortDay: shortDays[dayNumber - 1],
      threeLetterDay: threeLetterDays[dayNumber - 1],
      dateKey,
      dayOfMonth,
      isToday,
      isPast,
      template:first?.template || null,
      session:first?.session || null,
      status:first?.status || "REST",
      workouts,
    };
  });
}


const currentAssignmentOrder = [{ startsOn: "desc" }, { createdAt: "desc" }, { id: "desc" }] as const;
function nutritionOwner<T extends AssignmentIdentity>(rows: T[], day: string, today = day) {
  const nutrition = effectivePillar(rows,"NUTRITION",day,today);
  if (nutrition) return nutrition;
  // Legacy workout-only / habit-only assignments can carry personal targets, but
  // must never reintroduce an expired nutrition pillar from an older combined plan.
  return [effectivePillar(rows,"WORKOUT",day,today),effectivePillar(rows,"HABIT",day,today)].find(row => row && !includesPillar(row,"NUTRITION")) ?? null;
}

const coachNutritionAssignmentSelect = {
      ...effectiveAssignmentSelect,
      clientId: true,
      nutritionProgram: { select: { nutritionDefaults: true, durationWeeks: true } },
      overrides: {
        where: { targetId: null, category: { in: ["NUTRITION", nutritionTemplateCategory] } },
        select: { id: true, category: true, field: true, targetId: true, value: true, action: true, scope: true, weekNumber: true, effectiveOn: true, createdAt: true, revision: true },
      },
    } satisfies Prisma.ProgramAssignmentSelect;
type CoachNutritionAssignment = Prisma.ProgramAssignmentGetPayload<{ select: typeof coachNutritionAssignmentSelect }>;

/** Coach client detail needs the same macro context as Today, not the full athlete workspace. */
export async function getCoachNutritionSummary(args: {
  organizationId: string; clientId: string; timezone: string; personal: PersonalNutrition | null;
}) {
  const today = zonedDateKey(new Date(), args.timezone);
  const assignments = await prisma.programAssignment.findMany({
    where: { clientId: args.clientId, client: { organizationId: args.organizationId } },
    orderBy: [...currentAssignmentOrder],
    select: coachNutritionAssignmentSelect,
  });
  const current = coachNutritionSummary(nutritionOwner(assignments, today), args.personal, today);
  // A queued next assignment can supersede the old source before its planned changes.
  const days = [...new Set(assignments.map(row => assignmentDay(row.startsOn)).filter(day => day > today))].sort();
  for (const day of days) {
    if (current.nextChange && current.nextChange.date < day) break;
    const next = coachNutritionSummary(nutritionOwner(assignments, day),args.personal,day,false).targets;
    const targets = Object.fromEntries(nutritionFields.filter(field => next[field] !== current.targets[field]).map(field => [field,next[field] ?? null]));
    if (Object.keys(targets).length) return {...current,nextChange:{date:day,targets}};
    if (nutritionOwner(assignments,today)?.id !== nutritionOwner(assignments,day)?.id) return {...current,nextChange:undefined};
  }
  return current;
}

/** List view uses exactly the same active assignment/target resolver, in one batch. */
export async function getCoachAthleteNutritionTargets(args: {
  organizationId: string; timezone: string; clients: { id: string; nutritionPlan: PersonalNutrition | null }[];
}) {
  if (!args.clients.length) return new Map<string, NutritionTargets>();
  const today = zonedDateKey(new Date(), args.timezone);
  const assignments = await prisma.programAssignment.findMany({
    where: { startsOn: { lte: new Date(today + "T23:59:59Z") }, clientId: { in: args.clients.map(client => client.id) }, client: { organizationId: args.organizationId } },
    orderBy: [...currentAssignmentOrder],
    select: coachNutritionAssignmentSelect,
  });
  const byClient = new Map<string, CoachNutritionAssignment[]>();
  for (const assignment of assignments) { const rows = byClient.get(assignment.clientId) ?? []; rows.push(assignment); byClient.set(assignment.clientId,rows); }
  return new Map(args.clients.map(client => [client.id, coachNutritionSummary(nutritionOwner(byClient.get(client.id) ?? [], today), client.nutritionPlan, today, false).targets]));
}
function coachNutritionSummary(assignment: CoachNutritionAssignment | null, personal: PersonalNutrition | null, today: string, includeFuture = true) {
  if (!assignment) return {
    targets: resolvedNutritionTargets(null, personal, [], today, 1),
    inheritedTargets: resolvedNutritionTargets(null, personal, [], today, 1, true),
    programFields: [],
  };
  const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
  const durationWeeks = pillarDuration(assignment, includesPillar(assignment,"NUTRITION") ? "NUTRITION" : assignment.workoutEnabled ? "WORKOUT" : "HABIT");
  const week = pillarWeek(assignment, today);
  const defaults = nutritionAssignmentDefaults(snapshot, assignment.nutritionProgram);
  const targets = resolvedNutritionTargets(defaults, personal, assignment.overrides, today, week);
  return {
    targets,
    inheritedTargets: resolvedNutritionTargets(defaults, personal, assignment.overrides, today, week, true),
    programFields: nutritionFields.filter(field => effectiveNutritionField({ defaults: readNutritionTargets(defaults), personal: personal, overrides: assignment.overrides, day: today, week, field }).source === "program"),
    nextChange: includeFuture ? findNextNutritionChange({ defaults, personal: personal, overrides: assignment.overrides,
      startsOn: assignment.startsOn, endsOn: assignment.endsOn, weekOffset: assignment.weekOffset,
      durationWeeks, today, currentTargets: targets, weekStartsSunday:sundayBasedAssignment(assignment) }) : undefined,
  };
}

const nutritionAssignmentDefaults = (
  snapshot: ReturnType<typeof parseAssignmentSnapshot>, nutritionProgram: { nutritionDefaults: unknown } | null,
) => (snapshot?.nutrition || nutritionProgram)?.nutritionDefaults;

export async function getClientWorkspaceData(args: {
  organizationId: string;
  userId: string;
  role: string;
  previewClientId: string | null;
  weekNumber?: number;
  includeWorkoutHistory?: boolean;
  includeHabitSchedule?: boolean;
  workoutPreviewDate?: string;
  includeNutritionHistory?: boolean;
  now?: Date;
}) {
  const [organization, exerciseLibrary] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: args.organizationId },
      select: { name: true, timezone: true },
    }),
    prisma.exerciseLibraryEntry.findMany({
      where: { organizationId: args.organizationId, active: true },
      select: { name: true, role: true, videoUrl: true },
    }),
  ]);

  const now = args.now ?? new Date();
  const todayKey = zonedDateKey(now, organization.timezone);
  const currentWeekMonday = mondayOfWeek(todayKey);

  const clientWhere = { organizationId: args.organizationId, ...(args.role === "CLIENT" ? { userId: args.userId } : { id: args.previewClientId || "" }) };
  // Read identities first; only load full sessions and overrides for relevant assignments.
  const assignmentIdentities = await prisma.programAssignment.findMany({ where: { client: clientWhere }, select: effectiveAssignmentSelect, orderBy: [...currentAssignmentOrder] });
  const relevantIds = new Set<string>();
  const currentWeekSunday = assignmentWeekStart(todayKey,true);
  const firstWeekDate = currentWeekSunday < currentWeekMonday ? currentWeekSunday : currentWeekMonday;
  const lastWeekDate = addDays(currentWeekSunday > currentWeekMonday ? currentWeekSunday : currentWeekMonday,6);
  for (let day = firstWeekDate; day <= lastWeekDate; day = addDays(day, 1)) {
    for (const pillar of assignmentPillars) {
      const row = effectivePillar(assignmentIdentities,pillar,day,todayKey);
      if (row) relevantIds.add(row.id);
    }
  }
  // A requested training week can intersect a queued next program or an
  // earlier assignment. Hydrate all owners of its actual dates, not merely
  // the program that happens to own Today.
  const activeIdentity = assignmentPillars.map(pillar=>effectivePillar(assignmentIdentities,pillar,todayKey,todayKey)).find(Boolean);
  if (activeIdentity && args.weekNumber !== undefined && Number.isInteger(args.weekNumber)) {
    const pillar = assignmentPillars.find(p=>effectivePillar(assignmentIdentities,p,todayKey,todayKey)?.id===activeIdentity.id)!;
    const week = Math.max(1,Math.min(pillarDuration(activeIdentity,pillar),args.weekNumber));
    const start = addDays(assignmentWeekStart(assignmentDay(activeIdentity.startsOn),sundayBasedAssignment(activeIdentity)),(week-activeIdentity.weekOffset-1)*7);
    for(let day=start;day<=addDays(start,6);day=addDays(day,1)) {
      const row=effectivePillar(assignmentIdentities,"WORKOUT",day,todayKey);
      if(row) relevantIds.add(row.id);
    }
  }
  if(args.workoutPreviewDate) {
    const row=effectivePillar(assignmentIdentities,"WORKOUT",args.workoutPreviewDate,todayKey);
    if(row) relevantIds.add(row.id);
  }
  if (args.includeHabitSchedule) for (const row of assignmentIdentities) {
    const day = assignmentDay(row.startsOn);
    if (day > todayKey && effectivePillar(assignmentIdentities,"HABIT",day,todayKey)?.id === row.id) relevantIds.add(row.id);
  }
  const client = await prisma.client.findFirst({
    where: clientWhere,
    include: {
      assignedTrainer: { select: { name: true, email: true } },
      nutritionPlan: true,
      onboardingAgreement: { select: { acknowledgedAt: true, acknowledgedName: true } },
      athleteGoals: { where: { status: "ACTIVE" }, orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }] },
      checkIns: {
        where: { weekOf: { not: null } },
        orderBy: { weekOf: "desc" },
        take: 16,
      },
      calendarEvents: {
        where: { status: "SCHEDULED", type: { not: "BLOCKED" }, startsAt: { gte: now } },
        orderBy: { startsAt: "asc" },
        take: 12,
      },
      invoices: {
        where: { status: { in: ["OPEN", "PARTIAL", "PAST_DUE", "PAID"] } },
        include: { lineItems: { orderBy: { sortOrder: "asc" } } },
        orderBy: { createdAt: "desc" },
        take: 8,
      },
      subscriptions: {
        where: { status: { in: ["INCOMPLETE", "ACTIVE", "PAST_DUE", "PAUSED"] } },
        orderBy: { createdAt: "desc" },
        take: 6,
      },
      programAssignments: {
        where: { id: { in: [...relevantIds] } },
        include: {
          program: {
            include: {
              routines: { include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { dayOffset: "asc" } },
              workoutRevisions: {
                where: { active: true },
                include: {
                  templates: {
                    include: { exercises: { orderBy: { sortOrder: "asc" } } },
                    orderBy: { sortOrder: "asc" },
                  },
                },
                orderBy: [{ startWeek: "asc" }, { importedAt: "desc" }],
              },
            },
          },
          nutritionProgram: { include: { routines: { include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { dayOffset: "asc" } } } },
          habitProgram: { include: { routines: { include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { dayOffset: "asc" } } } },
          workoutSessions: {
            include: { results: true },
            orderBy: [{ weekNumber: "desc" }, { updatedAt: "desc" }],
          },
          coachingDayMoves: true,
          events: args.includeWorkoutHistory ? {
            where: { type: "STRUCTURE_UPDATE" },
            select: { metadata: true, createdAt: true },
            orderBy: { createdAt: "asc" },
          } : false,
          overrides: { orderBy: [{ createdAt: "asc" }, { revision: "asc" }] },
          assignedWorkoutTemplates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } },
          assignedRoutines: { include: { items: { where: { active: true }, orderBy: { sortOrder: "asc" } } }, orderBy: [{ dayOffset: "asc" }, { sortOrder: "asc" }] },
        },
        orderBy: [...currentAssignmentOrder],
      },
    },
  });

  if (!client) {
    return { organization, todayKey, currentWeekMonday, client: null, programData: null, workoutCalendar:null, workoutPreview:null, nutritionWeekTargets:null };
  }

  const libraryByName = new Map(exerciseLibrary.map((entry) => [entry.name.trim().toLowerCase(), entry]));
  const allAssignments = client.programAssignments;
  // Only the weekly calendar and Nutrition tab need historical values. Bound
  // reads to the displayed week plus the preceding snapshot; never load notes.
  let nutritionRevisions: PersonalNutritionRevision[] = [];
  let loggedNutritionTargets: LoggedNutritionTarget[] = [];
  if (args.includeNutritionHistory && firstWeekDate < todayKey) {
    // UTC midnight of the day before is earlier than the start of firstWeekDate
    // in every IANA timezone. Exact date resolution is organization-local below.
    const since = new Date(addDays(firstWeekDate,-1) + "T00:00:00Z");
    const select = {
      id: true, createdAt: true, coachOverride: true,
      caloriesTarget: true, proteinGrams: true, carbsGrams: true, fatGrams: true, waterOunces: true,
      weightLb: true, heightIn: true, age: true, sex: true, activityLevel: true, goal: true,
    } as const;
    const prior = await prisma.nutritionPlanHistory.findFirst({
      where: { clientId: client.id, createdAt: { lt: since } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { createdAt: true },
    });
    const [history, logs] = await Promise.all([
      prisma.nutritionPlanHistory.findMany({
        where: { clientId: client.id, createdAt: { gte: prior?.createdAt ?? since, lte: now } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], select,
      }),
      prisma.dailyCoachingLog.findMany({
        where: { clientId: client.id, kind: "NUTRITION", dayKey: { gte: firstWeekDate, lt: todayKey },
          itemKey: { in: nutritionFields.map(field => "metric:" + field) } },
        orderBy: { id: "desc" }, select: { dayKey: true, itemKey: true, target: true },
      }),
    ]);
    nutritionRevisions = history;
    loggedNutritionTargets = logs;
  }
  const nutritionForDay = (day: string) => {
    const selected = nutritionOwner(assignmentIdentities,day,todayKey);
    const row = selected ? allAssignments.find(item => item.id === selected.id) ?? null : null;
    const defaults = row ? nutritionAssignmentDefaults(parseAssignmentSnapshot(row.templateSnapshot),row.nutritionProgram) : null;
    const week = row ? pillarWeek(row,day) : 1;
    if (!args.includeNutritionHistory) return resolvedNutritionTargets(defaults,client.nutritionPlan,row?.overrides ?? [],day,week);
    return nutritionTargetsForHistoricalDay({
      defaults, current: client.nutritionPlan, overrides: row?.overrides ?? [], day, today: todayKey, week,
      revisions: nutritionRevisions, logs: loggedNutritionTargets, localDay: date => zonedDateKey(date,organization.timezone),
    });
  };
  const loadedAssignment = (pillar: "WORKOUT" | "NUTRITION" | "HABIT", day: string) => {
    const selected = effectivePillar(assignmentIdentities,pillar,day,todayKey);
    return selected ? allAssignments.find(row => row.id === selected.id) ?? null : null;
  };
  const workoutAssignment = loadedAssignment("WORKOUT",todayKey);
  const nutritionAssignment = loadedAssignment("NUTRITION",todayKey);
  const habitAssignment = loadedAssignment("HABIT",todayKey);
  const assignment = workoutAssignment || nutritionAssignment || habitAssignment;
  if (assignment) client.programAssignments = [assignment, ...allAssignments.filter(row => row.id !== assignment.id)];
  else client.programAssignments = [];
  const templateSnapshot = parseAssignmentSnapshot(assignment?.templateSnapshot);
  const workoutSource = workoutAssignment ? templateSnapshot?.workout || workoutAssignment.program : null;
  const durationWeeks = assignment ? pillarDuration(assignment,workoutAssignment ? "WORKOUT" : nutritionAssignment ? "NUTRITION" : "HABIT") : 1;
  const currentWeek = assignment
    ? Math.max(1,Math.min(durationWeeks,pillarWeek(assignment,todayKey)))
    : 1;
  const requestedWeek = Math.max(1, Math.min(durationWeeks, args.weekNumber || currentWeek));
  type FullAssignment = (typeof allAssignments)[number];
  const workoutSourceFor=(row:FullAssignment)=>parseAssignmentSnapshot(row.templateSnapshot)?.workout || row.program;
  const revisions = workoutAssignment ? workoutSource?.workoutRevisions || [] : [];
  const selectWorkoutWeek = (row:FullAssignment|null,week:number) => {
    if(!row) return null;
    const rows=row.assignedWorkoutTemplates;
    return rows.length ? assignedWorkoutWeek(rows,row.trackKey,week) : selectPhaseForWeek(workoutSourceFor(row).workoutRevisions||[],row.trackKey,week);
  };
  const revision = selectWorkoutWeek(workoutAssignment,requestedWeek);

    const buildTemplates = (row:FullAssignment,week:number): ClientWorkoutTemplate[] => {
      const workoutOverrides = resolvedOverrides(row.overrides, "WORKOUT", week);
      return (selectWorkoutWeek(row,week)?.templates || []).map((template) => ({
      id: template.id,
      name: template.name,
      dayLabel: template.dayLabel,
      scheduledDays: template.scheduledDays,
      sessionFocus: template.sessionFocus,
      bodyFocus: template.bodyFocus,
      purpose: template.purpose,
      exercises: template.exercises.filter(e=>!("active" in e)||e.active).map((exercise, idx) => {
        const lib = libraryByName.get(exercise.movement.trim().toLowerCase());
        const override = resolveWeekOverride<ExerciseWeekOverride>(exercise.weekOverrides, week);
        const movement = override.movement || exercise.movement;
        const resolvedLib = libraryByName.get(movement.trim().toLowerCase()) || lib;
        const value = (field: string, fallback: unknown) => workoutOverrides.has(`${exercise.id}:${field}`) ? workoutOverrides.get(`${exercise.id}:${field}`) : fallback;
        return {
          id: exercise.id,
          movement: String(value("movement", movement)),
          sets: value("sets", override.sets ?? exercise.sets) as string | null,
          reps: value("reps", override.reps ?? exercise.reps) as string | null,
          target: value("target", override.target ?? exercise.target) as string | null,
          intensity: value("intensity", override.intensity ?? exercise.intensity) as string | null,
          intensityDescription: value("intensityDescription", override.intensityDescription ?? exercise.intensityDescription) as string | null,
          rest: value("rest", override.rest ?? exercise.rest) as string | null,
          cues: value("cues", override.cues ?? exercise.cues) as string | null,
          intent: value("intent", override.intent ?? exercise.intent) as string | null,
          videoUrl: value("videoUrl", override.videoUrl ?? exercise.videoUrl ?? resolvedLib?.videoUrl ?? null) as string | null,
          section: classifySection(movement, idx, resolvedLib?.role),
        };
      }),
      }));
    };

    const sessionsFor = (row:FullAssignment, plannedMovement?:(exerciseId:string,week:number,loggedAt:Date)=>string|undefined): ClientSavedSession[] => row.workoutSessions.map((workout) => ({
      id: workout.id,
      templateId: workout.assignedWorkoutTemplateId || workout.workoutTemplateId || "",
      weekNumber: workout.weekNumber,
      sourceDayNumber: workout.sourceDayNumber,
      status: workout.status,
      startedAt: workout.startedAt?.toISOString() || null,
      completedAt: workout.completedAt?.toISOString() || null,
      painLevel: workout.painLevel,
      notes: workout.notes || "",
      results: workout.results.map((result) => ({
        exerciseId: result.assignedWorkoutExerciseId || result.workoutExerciseId || "",
        completed: result.completed,
        actualSets: result.actualSets || "",
        actualReps: result.actualReps || "",
        plannedMovement: plannedMovement?.(result.assignedWorkoutExerciseId || result.workoutExerciseId || "", workout.weekNumber, result.updatedAt),
        load: result.load || "",
        rpe: result.rpe?.toString() || "",
        rir: result.rir?.toString() || "",
        notes: result.notes || "",
        setLogs: parseSetLogs(result.setLogs),
      })),
    }));


  // A mixed week may contain rows from different plans with different source
  // weeks and week anchors. Construct each owner's seven days independently,
  // then select only its effective calendar date. Session/template IDs stay
  // tied to their original assignment; no logs, moves or templates are copied.
  const slotCache = new Map<string,WeekDaySlot[]>();
  const blankSlots = (start:string) => buildWeekSlots({assignmentId:"",startsOn:new Date(start+"T12:00:00Z"),weekNumber:1,sundayBased:isoDayOfWeek(start)===7,todayKey,templates:[],sessions:[]});
  const slotForDate = (day:string):WeekDaySlot|null => {
    const row = loadedAssignment("WORKOUT",day);
    if(!row) return null;
    const week=pillarWeek(row,day);
    const key=row.id+":"+week;
    let slots=slotCache.get(key);
    if(!slots) {
      slots=buildWeekSlots({
        assignmentId:row.id,
        startsOn:new Date(addDays(assignmentDay(row.startsOn),-row.weekOffset*7)+"T12:00:00Z"),
        weekNumber:week,sundayBased:sundayBasedAssignment(row),todayKey,
        templates:buildTemplates(row,week),sessions:sessionsFor(row),
        dayMoves:row.coachingDayMoves.filter(move=>move.weekNumber===week),
      });
      slotCache.set(key,slots);
    }
    return slots.find(slot=>slot.dateKey===day)??null;
  };
  const projectWeek=(start:string)=>blankSlots(start).map(slot=>slotForDate(slot.dateKey)??slot);
  const calendarStart=assignment ? assignmentWeekStart(todayKey,sundayBasedAssignment(assignment)) : currentWeekSunday;
  const calendarSlots=projectWeek(calendarStart);
  const requestedStart=assignment && requestedWeek!==currentWeek
    ? addDays(assignmentWeekStart(assignmentDay(assignment.startsOn),sundayBasedAssignment(assignment)),(requestedWeek-assignment.weekOffset-1)*7)
    : calendarStart;
  const requestedCalendarSlots=requestedStart===calendarStart ? calendarSlots : projectWeek(requestedStart);
  const workoutPreviewRow=args.workoutPreviewDate ? loadedAssignment("WORKOUT",args.workoutPreviewDate) : null;
  const workoutPreview=workoutPreviewRow && args.workoutPreviewDate
    ? {slot:slotForDate(args.workoutPreviewDate),programName:workoutSourceFor(workoutPreviewRow).name,
       phaseName:selectWorkoutWeek(workoutPreviewRow,pillarWeek(workoutPreviewRow,args.workoutPreviewDate))?.phaseName||"Client program"}
    : null;

  let programData: {
    assignmentId: string;
    workoutAssignmentId: string | null;
    programId: string;
    programName: string;
    phaseName: string;
    phaseOverview: string | null;
    phaseGoal: string | null;
    phaseStage: string;
    phaseStartWeek: number;
    phaseEndWeek: number;
    trackKey: string;
    durationWeeks: number;
    startsOn: Date;
    currentWeek: number;
    templates: ClientWorkoutTemplate[];
    sessions: ClientSavedSession[];
    workoutHistoryIdentity?: WorkoutHistoryIdentity;
    currentWeekSlots: WeekDaySlot[];
    requestedWeekSlots: WeekDaySlot[];
    routines: { id: string; name: string; dayOffset: number; items: { id: string; type: string; title: string; target: string | null; instructions: string | null }[] }[];
    nutritionTargets: NutritionTargets;
    nutritionTargetsByDate: Record<string, NutritionTargets>;
    nutritionAssignmentId: string | null;
    routinesByDate: Record<string, { id: string; type: string; title: string; target: string | null; instructions: string | null; assignmentId: string }[]>;
    habitSchedule?: HabitScheduleGroup[];
  } | null = null;

  if (assignment) {


    const templates = workoutAssignment ? buildTemplates(workoutAssignment,requestedWeek) : [];


    // Same-template workout history: resolve the movement prescribed for that
    // specific week, so a later movement override is not given the old load.
    const revisionExercises = new Map(args.includeWorkoutHistory ? (assignment.assignedWorkoutTemplates.length ? assignment.assignedWorkoutTemplates : revisions.flatMap(r=>r.templates)).flatMap((template) =>
      template.exercises.map((exercise) => [exercise.id, exercise] as const),
    ) : []);
    const movementOverrides = assignment.overrides.filter((override) => override.category === "WORKOUT" && override.field === "movement");
    const plannedMovement = (exerciseId: string, week: number, loggedAt: Date) => {
      const exercise = revisionExercises.get(exerciseId);
      if (!exercise) return undefined;
      const overrides = resolvedOverrides(movementOverrides.filter((override) =>
        override.targetId === exerciseId && override.createdAt <= loggedAt,
      ), "WORKOUT", week);
      const assignedMovement = overrides.get(`${exerciseId}:movement`);
      return typeof assignedMovement === "string"
        ? assignedMovement
        : resolveWeekOverride<ExerciseWeekOverride>(exercise.weekOverrides, week).movement
          || originalMovementAt(exerciseId, exercise.movement, loggedAt, assignment.events ?? []);
    };

    let workoutHistoryIdentity: WorkoutHistoryIdentity | undefined;
    if(args.includeWorkoutHistory&&assignment.assignedWorkoutTemplates.some(r=>r.scheduleDayCoverage!=null)){
      const rows=assignment.assignedWorkoutTemplates;
      const templateIds=[...new Set(rows.flatMap(r=>r.sourceTemplateId?[r.sourceTemplateId]:[]))];
      const exerciseIds=[...new Set(rows.flatMap(r=>r.exercises.flatMap(e=>e.sourceExerciseId?[e.sourceExerciseId]:[])))];
      const [sources,exercises]=await Promise.all([
        prisma.workoutTemplate.findMany({where:{id:{in:templateIds},revision:{programId:assignment.programId}},select:{id:true,logicalId:true}}),
        prisma.workoutTemplateExercise.findMany({where:{id:{in:exerciseIds},workoutTemplate:{revision:{programId:assignment.programId}}},select:{id:true,logicalId:true,workoutTemplate:{select:{id:true,logicalId:true}}}}),
      ]);
      const templatesById=new Map(sources.map(r=>[r.id,r.logicalId||r.id]));
      const exercisesById=new Map(exercises.map(e=>[e.id,{id:e.logicalId||e.id,workoutId:e.workoutTemplate.logicalId||e.workoutTemplate.id}]));
      workoutHistoryIdentity={workouts:{},exercises:{}};
      for(const row of rows) {
        const id=row.sourceTemplateId?templatesById.get(row.sourceTemplateId):undefined;
        if(!id) continue;
        workoutHistoryIdentity.workouts[row.id]=id;
        for(const exercise of row.exercises) {
          const ref=exercise.sourceExerciseId?exercisesById.get(exercise.sourceExerciseId):undefined;
          if(ref?.workoutId===id) workoutHistoryIdentity.exercises[exercise.id]=ref.id;
        }
      }
    }

    const sessions = workoutAssignment ? sessionsFor(workoutAssignment,plannedMovement) : [];
    const currentWeekSlots = calendarSlots;
    const requestedWeekSlots = requestedCalendarSlots;

    // Resolve routines against their own assignment and calendar week. Source IDs
    // keep daily logs and reminder completion joined to the correct record.
    const routineCache = new Map<string, ReturnType<typeof resolveAssignedRoutines>>();
    const routinesFor = (row: FullAssignment) => {
      const existing = routineCache.get(row.id);
      if (existing) return existing;
      const snap = parseAssignmentSnapshot(row.templateSnapshot);
      const result = resolveAssignedRoutines(row.assignedRoutines, {
        NUTRITION: (snap?.nutrition || row.nutritionProgram)?.routines ?? [],
        HABIT: (snap?.habits || row.habitProgram)?.routines ?? [],
      });
      routineCache.set(row.id,result);
      return result;
    };
    const datesForRoutine = (row: FullAssignment, dayOffset: number) => {
      const week = Math.floor(dayOffset / 7) + 1;
      const sourceDay = dayOffset % 7 + 1;
      const move = row.coachingDayMoves.find(m => m.weekNumber === week && m.sourceDayNumber === sourceDay && m.mode === "WHOLE_DAY");
      return { week, day: move ? isoDayOfWeek(assignmentDay(move.scheduledFor)) : sourceDay,
        date: move ? assignmentDay(move.scheduledFor) : assignmentDayDate(assignmentDay(row.startsOn),week-row.weekOffset,sourceDay,sundayBasedAssignment(row)) };
    };
    const routineItems = (row: FullAssignment, pillar: "NUTRITION" | "HABIT", day: string) => {
      const overrides = resolvedOverrides(row.overrides,pillar,pillarWeek(row,day));
      return routinesFor(row).flatMap(routine => datesForRoutine(row,routine.dayOffset).date === day ? routine.items.filter(item => item.type === pillar).map(item => ({
        ...item, assignmentId: row.id,
        title: String(overrides.get(`${item.id}:title`) ?? item.title),
        target: (overrides.get(`${item.id}:target`) ?? item.target) as string | null,
        instructions: (overrides.get(`${item.id}:instructions`) ?? item.instructions) as string | null,
      })) : []);
    };
    const routinesByDate = Object.fromEntries(currentWeekSlots.map(slot => [slot.dateKey, (["NUTRITION","HABIT"] as const).flatMap(pillar => {
      const row = loadedAssignment(pillar,slot.dateKey);
      // A custom routine attached to another still-current pillar is not lost
      // when the coach adds a previously missing template.
      const extra = [...new Map([loadedAssignment("WORKOUT",slot.dateKey), loadedAssignment("NUTRITION",slot.dateKey), loadedAssignment("HABIT",slot.dateKey)].filter((item): item is FullAssignment => Boolean(item && item.id !== row?.id)).map(item => [item.id,item])).values()];
      return [...(row ? routineItems(row,pillar,slot.dateKey) : []), ...extra.flatMap(item => {
        const hasTemplate = includesPillar(item,pillar);
        if (hasTemplate) return []; // superseded template and its previous customizations stay historical
        return routineItems(item,pillar,slot.dateKey);
      })];
    })]));
    const habitSchedule = args.includeHabitSchedule ? groupHabitSchedule(allAssignments.flatMap(row => routinesFor(row).flatMap(routine => {
      const { week, day, date } = datesForRoutine(row,routine.dayOffset);
      const selected = effectivePillar(assignmentIdentities,"HABIT",date,todayKey);
      const customOnOtherPillar = !includesPillar(row,"HABIT") && (effectivePillar(assignmentIdentities,"WORKOUT",date,todayKey)?.id === row.id || effectivePillar(assignmentIdentities,"NUTRITION",date,todayKey)?.id === row.id);
      if ((selected?.id !== row.id && !customOnOtherPillar) || date < assignmentDay(row.startsOn)) return [];
      const overrides = resolvedOverrides(row.overrides,"HABIT",week);
      return routine.items.filter(item => item.type === "HABIT").map(item => ({
        week, day, date, today: date === todayKey,
        title: String(overrides.get(`${item.id}:title`) ?? item.title),
        target: (overrides.get(`${item.id}:target`) ?? item.target) as string | null,
        instructions: (overrides.get(`${item.id}:instructions`) ?? item.instructions) as string | null,
      }));
    })), todayKey) : undefined;
    const names = [workoutAssignment ? workoutSource?.name : null,
      nutritionAssignment ? (parseAssignmentSnapshot(nutritionAssignment.templateSnapshot)?.nutrition || nutritionAssignment.nutritionProgram)?.name : null,
      habitAssignment ? (parseAssignmentSnapshot(habitAssignment.templateSnapshot)?.habits || habitAssignment.habitProgram)?.name : null].filter(Boolean);
    programData = {
      assignmentId: assignment.id,
      workoutAssignmentId: workoutAssignment?.id ?? null,
      programId: assignment.program.id,
      programName: names.join(" + ") || assignment.program.name,
      phaseName: revision?.phaseName || "Client program",
      phaseOverview: revision?.phaseOverview || null,
      phaseGoal: revision?.phaseGoal || null,
      phaseStage: revision?.phaseStage || "CUSTOM",
      phaseStartWeek: revision?.startWeek || 1,
      phaseEndWeek: revision?.endWeek || durationWeeks,
      trackKey: assignment.trackKey,
      durationWeeks,
      startsOn: assignment.startsOn,
      currentWeek,
      templates,
      sessions,
      workoutHistoryIdentity,
      currentWeekSlots,
      requestedWeekSlots,
      habitSchedule,
      routines: currentWeekSlots.map(slot => ({ id: slot.dateKey, name: slot.dateKey,
        dayOffset: (currentWeek - 1) * 7 + slot.dayNumber - 1, items: routinesByDate[slot.dateKey] })),
      routinesByDate,
      nutritionAssignmentId: nutritionOwner(assignmentIdentities,todayKey)?.id ?? null,
      nutritionTargets: nutritionForDay(todayKey),
      nutritionTargetsByDate: Object.fromEntries(currentWeekSlots.map(slot => [slot.dateKey, nutritionForDay(slot.dateKey)])),
    };
  }

  const workoutCalendar=workoutAssignment || calendarSlots.some(slot=>slot.workouts.length) || requestedCalendarSlots.some(slot=>slot.workouts.length)
    ? {currentWeek:workoutAssignment?currentWeek:1,requestedWeek:workoutAssignment?requestedWeek:1,durationWeeks:workoutAssignment?durationWeeks:1,
       programName:workoutAssignment?programData?.programName||"Training":"This week's training",
       phaseName:workoutAssignment?programData?.phaseName||"Client program":"Calendar week",
       phaseOverview:workoutAssignment?programData?.phaseOverview||null:null,phaseGoal:workoutAssignment?programData?.phaseGoal||null:null,
       currentWeekSlots:calendarSlots,requestedWeekSlots:workoutAssignment?requestedCalendarSlots:calendarSlots,workoutAssignmentId:workoutAssignment?.id??null}
    : null;
  // Standalone personal nutrition and between-program weeks still have a
  // real Sunday-through-Saturday calendar, not a blanket copy of today's values.
  const nutritionWeekTargets = args.includeNutritionHistory
    ? programData?.nutritionTargetsByDate ?? Object.fromEntries(Array.from({ length: 7 }, (_, i) => {
        const day = addDays(currentWeekSunday,i);
        return [day,nutritionForDay(day)];
      }))
    : null;
  return { organization, todayKey, currentWeekMonday, client, programData,workoutCalendar,workoutPreview,nutritionWeekTargets };
}
