import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { AssignmentCustomizer } from "@/components/AssignmentCustomizer";
import { ClientProgramStructureEditor } from "@/components/ClientProgramStructureEditor";
import { CoachTemplateAdditions, type TemplateAdditionKind } from "@/components/CoachTemplateAdditions";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { zonedDateKey } from "@/lib/client-experience";
import { nutritionDay, nutritionFields, nutritionLabels, nutritionTemplateCategory, nutritionWeek, resolvedNutritionTargets } from "@/lib/template-nutrition-targets";

function nutritionDefaults(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => typeof item === "number" || item === null,
    ),
  ) as Record<string, number | null>;
}

export default async function AssignmentPage({
  params,
}: {
  params: Promise<{ clientId: string; assignmentId: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const { clientId, assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({
    where: {
      id: assignmentId,
      clientId,
      program: { organizationId: session.user.organizationId },
      ...(session.user.role === "TRAINER" ? { client: { assignedTrainerId: session.user.id } } : {}),
    },
    include: {
      client: { select: { firstName: true, lastName: true, nutritionPlan: { select: { coachOverride: true, caloriesTarget: true, proteinGrams: true, carbsGrams: true, fatGrams: true, waterOunces: true } }, organization: { select: { timezone: true } } } },
      overrides: { orderBy: { createdAt: "desc" } },
      program: {
        include: {
          routines: {
            include: {
              items: {
                where: { type: "HABIT" },
                orderBy: { sortOrder: "asc" },
              },
            },
          },
          workoutRevisions: {
            where: { active: true },
            include: {
              templates: {
                include: { exercises: { orderBy: { sortOrder: "asc" } } },
              },
            },
          },
        },
      },
      nutritionProgram: {
        include: {
          routines: {
            include: {
              items: {
                where: { type: "NUTRITION" },
                orderBy: { sortOrder: "asc" },
              },
            },
          },
        },
      },
      habitProgram: {
        include: {
          routines: {
            include: {
              items: {
                where: { type: "HABIT" },
                orderBy: { sortOrder: "asc" },
              },
            },
          },
        },
      },
      assignedWorkoutTemplates: {
        where: { active: true },
        include: {
          exercises: {
            where: { active: true },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: [{ startWeek: "asc" }, { sortOrder: "asc" }],
      },
      assignedRoutines: {
        where: { active: true },
        include: {
          items: { where: { active: true }, orderBy: { sortOrder: "asc" } },
        },
        orderBy: [{ type: "asc" }, { dayOffset: "asc" }, { sortOrder: "asc" }],
      },
    },
  });
  if (!assignment) notFound();
  const exerciseLibrary = await prisma.exerciseLibraryEntry.findMany({
    where: { organizationId: session.user.organizationId, active: true },
    select: { name: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const snapshot = parseAssignmentSnapshot(assignment.templateSnapshot);
  const exercises = new Map<string, string>();
  const workoutRevisions =
    snapshot?.workout?.workoutRevisions || assignment.program.workoutRevisions;
  if (assignment.assignedWorkoutTemplates.length) {
    for (const template of assignment.assignedWorkoutTemplates)
      for (const exercise of template.exercises)
        exercises.set(exercise.id, `${template.name} · ${exercise.movement}`);
  } else if (assignment.workoutEnabled) {
    for (const revision of workoutRevisions)
      for (const template of revision.templates)
        for (const exercise of template.exercises)
          exercises.set(exercise.id, `${template.name} · ${exercise.movement}`);
  }
  const canApplyTemplateAdditions = ["OWNER", "ADMIN", "TRAINER"].includes(session.user.role);
  const additionKinds: TemplateAdditionKind[] = [];
  if (assignment.habitProgramId) additionKinds.push("HABIT");
  if (assignment.nutritionProgramId) additionKinds.push("NUTRITION");
  const habitSource = snapshot?.habits || assignment.habitProgram;
  const nutritionSource = snapshot?.nutrition || assignment.nutritionProgram;
  const today = zonedDateKey(new Date(), assignment.client.organization.timezone);
  const effectiveNutrition = nutritionSource ? resolvedNutritionTargets(nutritionSource.nutritionDefaults, assignment.client.nutritionPlan, assignment.overrides, today, nutritionWeek(nutritionDay(assignment.startsOn), today, assignment.weekOffset,snapshot?.weekStartsSunday)) : null;
  const habits = (assignment.assignedRoutines.length
    ? assignment.assignedRoutines.filter((routine) => routine.type === "HABIT")
    : habitSource?.routines || []
  ).flatMap((routine) =>
    routine.items.map((item) => ({
      id: item.id,
      label: `${routine.name} · ${item.title}`,
    })),
  );
  return (
    <>
      <Link
        href={`/clients/${clientId}`}
        className="text-sm font-bold underline"
      >
        Client profile · Coach and program assignment
      </Link>
      <PageHeader
        eyebrow="ATHLETE PROGRAM"
        title={`${assignment.client.firstName} ${assignment.client.lastName} · Client program`}
        description="Assignment-only changes. The reusable program and athlete baseline stay unchanged."
      />
      <Link href={`/clients/${clientId}#client-management`} className="mb-5 inline-block rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Assign another program or template</Link>
      {canApplyTemplateAdditions && assignment.status === "ACTIVE" && additionKinds.length > 0 && (
        <CoachTemplateAdditions
          key={assignment.id}
          assignmentId={assignment.id}
          athleteName={`${assignment.client.firstName} ${assignment.client.lastName}`}
          kinds={additionKinds}
        />
      )}
      <ClientProgramStructureEditor
        assignmentId={assignment.id}
        sessions={assignment.assignedWorkoutTemplates.map((template) => ({
          id: template.id,
          name: template.name,
          dayLabel: template.dayLabel,
          dayNumber: template.scheduledDays[0] || 1,
          startWeek: template.startWeek,
          endWeek: template.endWeek,
          exercises: template.exercises.map((exercise) => ({
            id: exercise.id,
            movement: exercise.movement,
            sets: exercise.sets,
            reps: exercise.reps,
          })),
        }))}
        routines={assignment.assignedRoutines.map((routine) => ({
          id: routine.id,
          name: routine.name,
          dayOffset: routine.dayOffset,
          type: routine.type,
          items: routine.items.map((item) => ({
            id: item.id,
            title: item.title,
            target: item.target,
          })),
        }))}
        exerciseLibrary={exerciseLibrary.map((item) => item.name)}
      />
      <div className="mt-10 border-t border-field-stone/50 pt-8">
        <h2 className="mb-6 text-xl font-black">Athlete-specific values</h2>
      {effectiveNutrition && <section aria-label="Current nutrition targets" className="mb-5">
        <h3 className="font-semibold">Current nutrition targets</h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{nutritionFields.map(field => effectiveNutrition[field] != null && <li key={field}>{nutritionLabels[field]}: {effectiveNutrition[field]}</li>)}</ul>
      </section>}
      <AssignmentCustomizer
        assignmentId={assignment.id}
        durationWeeks={
          snapshot?.workout?.durationWeeks ||
          assignment.program.durationWeeks ||
          1
        }
        nutrition={
          nutritionSource
            ? nutritionDefaults(nutritionSource.nutritionDefaults)
            : null
        }
        habits={habits}
        exercises={[...exercises].map(([id, label]) => ({ id, label }))}
        overrides={assignment.overrides.filter(item => item.category !== nutritionTemplateCategory).slice(0, 100).map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        }))}
      />
      </div>
    </>
  );
}
