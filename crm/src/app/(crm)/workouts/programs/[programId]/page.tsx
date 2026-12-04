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
  const [program, references, exerciseLibrary] = await Promise.all([
    prisma.program.findFirst({ where: { id: programId, organizationId: session.user.organizationId }, include: { workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, take: 1 } } }),
    prisma.trainingReference.findMany({ where: { organizationId: session.user.organizationId }, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }),
    prisma.exerciseLibraryEntry.findMany({ where: { organizationId: session.user.organizationId, active: true }, orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const revision = program?.workoutRevisions[0];
  if (!program || !revision) notFound();
  const initial: WorkoutProgramDraft = {
    name: program.name,
    description: text(program.description),
    durationWeeks: program.durationWeeks || 1,
    phaseName: revision.phaseName,
    phaseOverview: text(revision.phaseOverview),
    phaseGoal: text(revision.phaseGoal),
    workouts: revision.templates.map((workout) => ({
      name: workout.name,
      dayLabel: workout.dayLabel,
      scheduledDays: workout.scheduledDays,
      sessionFocus: workout.sessionFocus,
      bodyFocus: text(workout.bodyFocus),
      purpose: text(workout.purpose),
      exercises: workout.exercises.map((exercise) => {
        const libraryEntry = exerciseLibrary.find((entry) => entry.name === exercise.movement);
        return { movement: exercise.movement, libraryFocus: libraryEntry?.focus || "", libraryRole: libraryEntry?.role || "", sets: text(exercise.sets), reps: text(exercise.reps), target: text(exercise.target), intensity: text(exercise.intensity), intensityDescription: text(exercise.intensityDescription), rest: text(exercise.rest), cues: text(exercise.cues), intent: text(exercise.intent), videoUrl: text(exercise.videoUrl) || text(libraryEntry?.videoUrl) };
      }),
    })),
  };

  return <>
    <div className="mb-5"><Link href="/workouts" className="text-sm font-bold text-[#47742c] underline">Workout programs</Link></div>
    <PageHeader eyebrow="PROGRAM DETAIL" title={program.name} description={`${program.durationWeeks || 1} weeks · ${revision.templates.length} workout templates`} />
    <section className="mb-6 grid overflow-hidden rounded-2xl border border-[#dce4dc] bg-white md:grid-cols-2">
      <div className="border-b border-[#dce4dc] p-5 md:border-b-0 md:border-r"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE OVERVIEW</p><p className="mt-2">{revision.phaseOverview || "Not set"}</p></div>
      <div className="p-5"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE GOAL</p><p className="mt-2">{revision.phaseGoal || "Not set"}</p></div>
    </section>
    <div className="mb-6 flex justify-end"><Link href="/training-library" className="rounded-lg border border-[#91a494] bg-white px-3 py-2 text-sm font-black">Manage training library</Link></div>
    <WorkoutProgramEditor
      programId={program.id}
      initial={initial}
      references={references.map((entry) => ({ type: entry.type, name: entry.name, intent: entry.intent, purpose: text(entry.purpose) }))}
      exerciseLibrary={exerciseLibrary.map((entry) => ({ name: entry.name, focus: entry.focus, role: entry.role, subcategory: text(entry.subcategory), notes: text(entry.notes), cues: text(entry.cues), intent: text(entry.intent), defaultRest: text(entry.defaultRest), defaultIntensity: text(entry.defaultIntensity), defaultTarget: text(entry.defaultTarget), videoUrl: text(entry.videoUrl) }))}
    />
  </>;
}
