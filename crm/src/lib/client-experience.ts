import { addDays, isoDayOfWeek, mondayOfWeek } from "@/lib/calendar-day-key";
export { addDays, isoDayOfWeek, mondayOfWeek } from "@/lib/calendar-day-key";
import { assignedWorkoutWeek } from "@/lib/workout-sync-coverage";
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { effectiveNutritionField, findNextNutritionChange, nutritionFields, readNutritionTargets, nutritionTemplateCategory, resolvedNutritionTargets, type NutritionTargets, type PersonalNutrition } from "@/lib/template-nutrition-targets";
import { groupHabitSchedule, type HabitScheduleGroup } from "@/lib/habit-schedule";
import { resolveAssignedRoutines } from "@/lib/assigned-routine-resolution";
import { prisma } from "@/lib/prisma";
import { programWeek, resolveWeekOverride, selectPhaseForWeek } from "@/lib/program-phases";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { originalMovementAt, type WorkoutHistoryIdentity } from "@/lib/workout-history";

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
  startsOn: Date;
  weekNumber: number;
  todayKey: string;
  templates: ClientWorkoutTemplate[];
  sessions: ClientSavedSession[];
  dayMoves?: { sourceDayNumber: number; scheduledFor: Date; mode: string }[];
}): WeekDaySlot[] {
  const startMonday = mondayOfWeek(args.startsOn.toISOString().slice(0, 10));
  const weekMonday = addDays(startMonday, (args.weekNumber - 1) * 7);

  return Array.from({ length: 7 }, (_, index) => {
    const dayNumber = index + 1;
    const dateKey = addDays(weekMonday, index);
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
      if (item.targetDayNumber !== dayNumber || seen.has(item.item.id)) return [];
      seen.add(item.item.id);
      const session = args.sessions.find((saved) => saved.templateId === item.item.id && saved.weekNumber === args.weekNumber) || null;
      const status: ScheduledWorkout["status"] =
        session?.status === "COMPLETED" || session?.status === "IN_PROGRESS" || session?.status === "SKIPPED"
          ? session.status : isToday ? "TODAY" : isPast ? "MISSED" : "UPCOMING";
      return [{template:item.item, session, status, sourceDayNumber:item.sourceDayNumber, moveMode:item.mode}];
    });
    // Preserve the original first source day for daily routines/check-ins.
    const first = workouts[0];

    return {
      dayNumber,
      sourceDayNumber: first?.sourceDayNumber || null,
      moveMode: first?.moveMode || "WHOLE_DAY",
      shortDay: shortDays[index],
      threeLetterDay: threeLetterDays[index],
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


const currentAssignmentWhere = (today: string) => ({ status: "ACTIVE", startsOn: { lte: new Date(today + "T23:59:59Z") } }) as const;
const currentAssignmentOrder = { startsOn: "desc" } as const;

const coachNutritionAssignmentSelect = {
      clientId: true, startsOn: true, endsOn: true, weekOffset: true, templateSnapshot: true,
      program: { select: { durationWeeks: true } },
      nutritionProgram: { select: { nutritionDefaults: true } },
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
  const assignment = await prisma.programAssignment.findFirst({
    where: { ...currentAssignmentWhere(today), clientId: args.clientId, client: { organizationId: args.organizationId } },
    orderBy: currentAssignmentOrder,
    select: coachNutritionAssignmentSelect,
  });
  return coachNutritionSummary(assignment, args.personal, today);
}

/** List view uses exactly the same active assignment/target resolver, in one batch. */
export async function getCoachAthleteNutritionTargets(args: {
  organizationId: string; timezone: string; clients: { id: string; nutritionPlan: PersonalNutrition | null }[];
}) {
  if (!args.clients.length) return new Map<string, NutritionTargets>();
  const today = zonedDateKey(new Date(), args.timezone);
  const assignments = await prisma.programAssignment.findMany({
    where: { ...currentAssignmentWhere(today), clientId: { in: args.clients.map(client => client.id) }, client: { organizationId: args.organizationId } },
    orderBy: currentAssignmentOrder,
    distinct: ["clientId"],
    select: coachNutritionAssignmentSelect,
  });
  const byClient = new Map(assignments.map(assignment => [assignment.clientId, assignment]));
  return new Map(args.clients.map(client => [client.id, coachNutritionSummary(byClient.get(client.id) ?? null, client.nutritionPlan, today, false).targets]));
}
function coachNutritionSummary(assignment: CoachNutritionAssignment | null, personal: PersonalNutrition | null, today: string, includeFuture = true) {
  if (!assignment) return {
    targets: resolvedNutritionTargets(null, personal, [], today, 1),
    inheritedTargets: resolvedNutritionTargets(null, personal, [], today, 1, true),
    programFields: [],
  };
  const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
  const durationWeeks = nutritionAssignmentDuration(snapshot, assignment.program.durationWeeks);
  const week = currentAssignmentWeek(assignment, today, durationWeeks);
  const defaults = nutritionAssignmentDefaults(snapshot, assignment.nutritionProgram);
  const targets = resolvedNutritionTargets(defaults, personal, assignment.overrides, today, week);
  return {
    targets,
    inheritedTargets: resolvedNutritionTargets(defaults, personal, assignment.overrides, today, week, true),
    programFields: nutritionFields.filter(field => effectiveNutritionField({ defaults: readNutritionTargets(defaults), personal: personal, overrides: assignment.overrides, day: today, week, field }).source === "program"),
    nextChange: includeFuture ? findNextNutritionChange({ defaults, personal: personal, overrides: assignment.overrides,
      startsOn: assignment.startsOn, endsOn: assignment.endsOn, weekOffset: assignment.weekOffset,
      durationWeeks, today, currentTargets: targets }) : undefined,
  };
}

const nutritionAssignmentDuration = (snapshot: ReturnType<typeof parseAssignmentSnapshot>, programWeeks: number | null) =>
  snapshot?.workout?.durationWeeks || programWeeks || 4;
const nutritionAssignmentDefaults = (
  snapshot: ReturnType<typeof parseAssignmentSnapshot>, nutritionProgram: { nutritionDefaults: unknown } | null,
) => (snapshot?.nutrition || nutritionProgram)?.nutritionDefaults;
const currentAssignmentWeek = (assignment: { startsOn: Date; weekOffset: number }, today: string, durationWeeks: number) =>
  programWeek(computeCurrentProgramWeek(assignment.startsOn, today, durationWeeks), assignment.weekOffset, durationWeeks);

export async function getClientWorkspaceData(args: {
  organizationId: string;
  userId: string;
  role: string;
  previewClientId: string | null;
  weekNumber?: number;
  includeWorkoutHistory?: boolean;
  includeHabitSchedule?: boolean;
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

  const client = await prisma.client.findFirst({
    where: {
      organizationId: args.organizationId,
      ...(args.role === "CLIENT" ? { userId: args.userId } : { id: args.previewClientId || "" }),
    },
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
        where: currentAssignmentWhere(todayKey),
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
        orderBy: currentAssignmentOrder,
        take: 1,
      },
    },
  });

  if (!client) {
    return { organization, todayKey, currentWeekMonday, client: null, programData: null };
  }

  const libraryByName = new Map(exerciseLibrary.map((entry) => [entry.name.trim().toLowerCase(), entry]));
  const assignment = client.programAssignments[0] || null;
  const templateSnapshot = parseAssignmentSnapshot(assignment?.templateSnapshot);
  const workoutSource = templateSnapshot?.workout || assignment?.program || null;
  const durationWeeks = nutritionAssignmentDuration(templateSnapshot, assignment?.program.durationWeeks ?? null);
  const currentWeek = assignment
    ? currentAssignmentWeek(assignment, todayKey, durationWeeks)
    : 1;
  const requestedWeek = Math.max(1, Math.min(durationWeeks, args.weekNumber || currentWeek));
  const revisions = assignment?.workoutEnabled ? workoutSource?.workoutRevisions || [] : [];
  const selectWorkoutWeek = (week:number) => {
    if(!assignment?.workoutEnabled) return null;
    const rows=assignment.assignedWorkoutTemplates;
    return rows.length ? assignedWorkoutWeek(rows,assignment.trackKey,week) : selectPhaseForWeek(revisions,assignment.trackKey,week);
  };
  const revision = selectWorkoutWeek(requestedWeek);

  let programData: {
    assignmentId: string;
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
    habitSchedule?: HabitScheduleGroup[];
  } | null = null;

  if (assignment) {

    const habitOverrides = resolvedOverrides(assignment.overrides, "HABIT", requestedWeek);
    const nutritionOverrides = resolvedOverrides(assignment.overrides, "NUTRITION", requestedWeek);
    const buildTemplates = (week:number): ClientWorkoutTemplate[] => {
      const workoutOverrides = resolvedOverrides(assignment.overrides, "WORKOUT", week);
      return (selectWorkoutWeek(week)?.templates || []).map((template) => ({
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
    const templates = buildTemplates(requestedWeek);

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

    const sessions: ClientSavedSession[] = assignment.workoutSessions.map((workout) => ({
      id: workout.id,
      templateId: workout.assignedWorkoutTemplateId || workout.workoutTemplateId || "",
      weekNumber: workout.weekNumber,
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
        plannedMovement: plannedMovement(result.assignedWorkoutExerciseId || result.workoutExerciseId || "", workout.weekNumber, result.updatedAt),
        load: result.load || "",
        rpe: result.rpe?.toString() || "",
        rir: result.rir?.toString() || "",
        notes: result.notes || "",
        setLogs: parseSetLogs(result.setLogs),
      })),
    }));

    const currentWeekSlots = buildWeekSlots({
      startsOn: assignment.startsOn,
      weekNumber: currentWeek,
      todayKey,
      templates: requestedWeek===currentWeek ? templates : buildTemplates(currentWeek),
      sessions,
      dayMoves: assignment.coachingDayMoves.filter((move) => move.weekNumber === currentWeek),
    });

    const requestedWeekSlots = requestedWeek === currentWeek ? currentWeekSlots : buildWeekSlots({
      startsOn: assignment.startsOn, weekNumber: requestedWeek, todayKey, templates, sessions,
      dayMoves: assignment.coachingDayMoves.filter((move) => move.weekNumber === requestedWeek),
    });

    const nutritionSource = templateSnapshot?.nutrition || assignment.nutritionProgram;
    const nutritionDefaults = nutritionAssignmentDefaults(templateSnapshot, assignment.nutritionProgram);
    const habitSource = templateSnapshot?.habits || assignment.habitProgram;
    const sourceRoutines = resolveAssignedRoutines(assignment.assignedRoutines, {
      NUTRITION: nutritionSource?.routines ?? [],
      HABIT: habitSource?.routines ?? [],
    });
    const habitSchedule = args.includeHabitSchedule ? (() => {
      const startsOn = assignment.startsOn.toISOString().slice(0, 10);
      const endsOn = assignment.endsOn?.toISOString().slice(0, 10);
      const firstMonday = mondayOfWeek(startsOn);
      const overridesByWeek = new Map<number, ReturnType<typeof resolvedOverrides>>();
      return groupHabitSchedule(sourceRoutines.flatMap((routine) => {
        const week = Math.floor(routine.dayOffset / 7) + 1;
        const sourceDay = routine.dayOffset % 7 + 1;
        if (week < 1) return [];
        const currentSlot = week === currentWeek ? currentWeekSlots.find((slot) =>
          slot.sourceDayNumber === sourceDay && slot.moveMode === "WHOLE_DAY") : null;
        const otherMove = week !== currentWeek && assignment.workoutEnabled ? assignment.coachingDayMoves.find((move) =>
          move.weekNumber === week && move.sourceDayNumber === sourceDay && move.mode === "WHOLE_DAY") : null;
        const day = currentSlot?.dayNumber ?? (otherMove ? isoDayOfWeek(otherMove.scheduledFor.toISOString().slice(0, 10)) : sourceDay);
        const date = addDays(firstMonday, (week - 1) * 7 + day - 1);
        const today = week === currentWeek && Boolean(currentWeekSlots.find((slot) => slot.dayNumber === day)?.isToday);
        const overrides = overridesByWeek.get(week) ?? resolvedOverrides(assignment.overrides, "HABIT", week);
        overridesByWeek.set(week, overrides);
        return routine.items.filter((item) => item.type === "HABIT").map((item) => ({
          week, day, today, date: date >= startsOn && (!endsOn || date <= endsOn) && week <= durationWeeks ? date : "",
          title: String(overrides.get(`${item.id}:title`) ?? item.title),
          target: (overrides.get(`${item.id}:target`) ?? item.target) as string | null,
          instructions: (overrides.get(`${item.id}:instructions`) ?? item.instructions) as string | null,
        }));
      }), todayKey);
    })() : undefined;
    const sourceNames = [assignment.workoutEnabled ? workoutSource?.name : null, nutritionSource?.name, habitSource?.name].filter((item): item is string => Boolean(item));
    programData = {
      assignmentId: assignment.id,
      programId: assignment.program.id,
      programName: sourceNames.join(" + ") || assignment.program.name,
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
      routines: sourceRoutines.map((routine) => {
        const overrides = routine.items[0]?.type === "NUTRITION" ? nutritionOverrides : habitOverrides;
        return { ...routine, items: routine.items.map((item) => ({ ...item, title: String(overrides.get(`${item.id}:title`) ?? item.title), target: (overrides.get(`${item.id}:target`) ?? item.target) as string | null, instructions: (overrides.get(`${item.id}:instructions`) ?? item.instructions) as string | null })) };
      }),
      nutritionTargets: resolvedNutritionTargets(nutritionDefaults, client.nutritionPlan, assignment.overrides, todayKey, currentWeek),
      nutritionTargetsByDate: Object.fromEntries(currentWeekSlots.map(slot => [slot.dateKey, resolvedNutritionTargets(nutritionDefaults, client.nutritionPlan, assignment.overrides, slot.dateKey, currentWeek)])),
    };
  }

  return { organization, todayKey, currentWeekMonday, client, programData };
}
