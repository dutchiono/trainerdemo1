import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { WorkoutProgramEditor, type WorkoutProgramDraft } from "@/components/WorkoutProgramEditor";

const text = (value: string | null | undefined) => value || "";

export default async function EditWorkoutProgramPage({ params }: { params: Promise<{ programId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/workouts");
  const { programId } = await params;
  const program = await prisma.program.findFirst({
    where: { id: programId, organizationId: session.user.organizationId },
    include: { workoutRevisions: { where: { active: true }, include: { guideEntries: { orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }, templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, take: 1 } },
  });
  const revision = program?.workoutRevisions[0];
  if (!program || !revision) notFound();
  const initial: WorkoutProgramDraft = {
    name: program.name,
    description: text(program.description),
    durationWeeks: program.durationWeeks || 1,
    phaseName: revision.phaseName,
    phaseOverview: text(revision.phaseOverview),
    phaseGoal: text(revision.phaseGoal),
    guideEntries: revision.guideEntries.map((entry) => ({ type: entry.type, name: entry.name, intent: entry.intent, purpose: text(entry.purpose) })),
    workouts: revision.templates.map((workout) => ({ name: workout.name, dayLabel: workout.dayLabel, scheduledDays: workout.scheduledDays, sessionFocus: workout.sessionFocus, bodyFocus: text(workout.bodyFocus), purpose: text(workout.purpose), exercises: workout.exercises.map((exercise) => ({ movement: exercise.movement, sets: text(exercise.sets), reps: text(exercise.reps), target: text(exercise.target), intensity: text(exercise.intensity), intensityDescription: text(exercise.intensityDescription), rest: text(exercise.rest), cues: text(exercise.cues), intent: text(exercise.intent) })) })),
  };
  return <><div className="mb-5"><Link href="/workouts" className="text-sm font-bold text-[#47742c] underline">Workout programs</Link></div><PageHeader eyebrow="PROGRAM EDITOR" title={program.name} description="Edit flags, workout days, exercises, prescriptions, cues, and intent." /><WorkoutProgramEditor programId={program.id} initial={initial} /></>;
}
