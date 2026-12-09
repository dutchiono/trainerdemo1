import "server-only";
import { prisma } from "@/lib/prisma";
import { programWeek, resolveWeekOverride, selectPhaseForWeek } from "@/lib/program-phases";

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

export type WeekDaySlot = {
  dayNumber: number; // 1 = Mon .. 7 = Sun
  sourceDayNumber: number | null; // original program day before a client move
  moveMode: "WHOLE_DAY" | "WORKOUT_ONLY";
  shortDay: string; // M, T, W, T, F, S, S
  threeLetterDay: string; // MON..SUN
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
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

export function isoDayOfWeek(dateKey: string) {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day; // 1 = Mon .. 7 = Sun
}

export function mondayOfWeek(dateKey: string) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const diff = isoDayOfWeek(dateKey) - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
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
    const match = scheduled.find((item) => item.targetDayNumber === dayNumber) || null;
    const template = match?.item || null;
    const session = template
      ? args.sessions.find((item) => item.templateId === template.id && item.weekNumber === args.weekNumber) || null
      : null;

    let status: WeekDaySlot["status"] = "REST";
    if (template) {
      if (session?.status === "COMPLETED") status = "COMPLETED";
      else if (session?.status === "IN_PROGRESS") status = "IN_PROGRESS";
      else if (session?.status === "SKIPPED") status = "SKIPPED";
      else if (isToday) status = "TODAY";
      else if (isPast) status = "MISSED";
      else status = "UPCOMING";
    }

    return {
      dayNumber,
      sourceDayNumber: match?.sourceDayNumber || null,
      moveMode: match?.mode || "WHOLE_DAY",
      shortDay: shortDays[index],
      threeLetterDay: threeLetterDays[index],
      dateKey,
      dayOfMonth,
      isToday,
      isPast,
      template,
      session,
      status,
    };
  });
}

export async function getClientWorkspaceData(args: {
  organizationId: string;
  userId: string;
  role: string;
  previewClientId: string | null;
  weekNumber?: number;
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

  const todayKey = zonedDateKey(new Date(), organization.timezone);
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
        where: { status: "SCHEDULED", startsAt: { gte: new Date(Date.now() - 86_400_000) } },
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
        where: { status: "ACTIVE", startsOn: { lte: new Date(`${todayKey}T23:59:59Z`) } },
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
          workoutSessions: {
            include: { results: true },
            orderBy: [{ weekNumber: "desc" }, { updatedAt: "desc" }],
          },
          coachingDayMoves: true,
        },
        orderBy: { startsOn: "desc" },
        take: 1,
      },
    },
  });

  if (!client) {
    return { organization, todayKey, currentWeekMonday, client: null, programData: null };
  }

  const libraryByName = new Map(exerciseLibrary.map((entry) => [entry.name.trim().toLowerCase(), entry]));
  const assignment = client.programAssignments[0] || null;
  const durationWeeks = assignment?.program.durationWeeks || 4;
  const currentWeek = assignment
    ? programWeek(computeCurrentProgramWeek(assignment.startsOn, todayKey, durationWeeks), assignment.weekOffset, durationWeeks)
    : 1;
  const requestedWeek = Math.max(1, Math.min(durationWeeks, args.weekNumber || currentWeek));
  const revisions = assignment?.program.workoutRevisions || [];
  const revision = selectPhaseForWeek(revisions, assignment?.trackKey || "STANDARD", requestedWeek);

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
    currentWeekSlots: WeekDaySlot[];
    routines: { id: string; name: string; dayOffset: number; items: { id: string; type: string; title: string; target: string | null }[] }[];
  } | null = null;

  if (assignment && revision) {
    const templates: ClientWorkoutTemplate[] = revision.templates.map((template) => ({
      id: template.id,
      name: template.name,
      dayLabel: template.dayLabel,
      scheduledDays: template.scheduledDays,
      sessionFocus: template.sessionFocus,
      bodyFocus: template.bodyFocus,
      purpose: template.purpose,
      exercises: template.exercises.map((exercise, idx) => {
        const lib = libraryByName.get(exercise.movement.trim().toLowerCase());
        const override = resolveWeekOverride<ExerciseWeekOverride>(exercise.weekOverrides, requestedWeek);
        const movement = override.movement || exercise.movement;
        const resolvedLib = libraryByName.get(movement.trim().toLowerCase()) || lib;
        return {
          id: exercise.id,
          movement,
          sets: override.sets ?? exercise.sets,
          reps: override.reps ?? exercise.reps,
          target: override.target ?? exercise.target,
          intensity: override.intensity ?? exercise.intensity,
          intensityDescription: override.intensityDescription ?? exercise.intensityDescription,
          rest: override.rest ?? exercise.rest,
          cues: override.cues ?? exercise.cues,
          intent: override.intent ?? exercise.intent,
          videoUrl: override.videoUrl ?? exercise.videoUrl ?? resolvedLib?.videoUrl ?? null,
          section: classifySection(movement, idx, resolvedLib?.role),
        };
      }),
    }));

    const sessions: ClientSavedSession[] = assignment.workoutSessions.map((workout) => ({
      id: workout.id,
      templateId: workout.workoutTemplateId,
      weekNumber: workout.weekNumber,
      status: workout.status,
      startedAt: workout.startedAt?.toISOString() || null,
      completedAt: workout.completedAt?.toISOString() || null,
      painLevel: workout.painLevel,
      notes: workout.notes || "",
      results: workout.results.map((result) => ({
        exerciseId: result.workoutExerciseId,
        completed: result.completed,
        actualSets: result.actualSets || "",
        actualReps: result.actualReps || "",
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
      templates,
      sessions,
      dayMoves: assignment.coachingDayMoves.filter((move) => move.weekNumber === currentWeek),
    });

    programData = {
      assignmentId: assignment.id,
      programId: assignment.program.id,
      programName: assignment.program.name,
      phaseName: revision.phaseName,
      phaseOverview: revision.phaseOverview,
      phaseGoal: revision.phaseGoal,
      phaseStage: revision.phaseStage,
      phaseStartWeek: revision.startWeek,
      phaseEndWeek: revision.endWeek,
      trackKey: assignment.trackKey,
      durationWeeks,
      startsOn: assignment.startsOn,
      currentWeek,
      templates,
      sessions,
      currentWeekSlots,
      routines: assignment.program.routines,
    };
  }

  return { organization, todayKey, currentWeekMonday, client, programData };
}
