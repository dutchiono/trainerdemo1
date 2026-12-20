import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { WorkoutProgramEditor, type WorkoutProgramDraft } from "@/components/WorkoutProgramEditor";

const text = (value: string | null | undefined) => value || "";

export default async function EditWorkoutProgramPage({ params, searchParams }: { params: Promise<{ programId: string }>; searchParams: Promise<{ phase?: string; new?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/workouts");
  const [{ programId }, query] = await Promise.all([params, searchParams]);
  const [program, references, exerciseLibrary, sessionLibrary] = await Promise.all([
    prisma.program.findFirst({ where: { id: programId, organizationId: session.user.organizationId }, include: { workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, orderBy: [{ trackKey: "asc" }, { startWeek: "asc" }] } } }),
    prisma.trainingReference.findMany({ where: { organizationId: session.user.organizationId }, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }),
    prisma.exerciseLibraryEntry.findMany({ where: { organizationId: session.user.organizationId, active: true }, orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    prisma.workoutTemplate.findMany({ where: { revision: { active: true, program: { organizationId: session.user.organizationId } } }, include: { revision: { include: { program: { select: { name: true } } } }, exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: [{ revision: { program: { name: "asc" } } }, { revision: { startWeek: "asc" } }, { sortOrder: "asc" }] }),
  ]);
  const revision = program?.workoutRevisions.find((item) => item.id === query.phase) || program?.workoutRevisions[0];
  if (!program || !revision) notFound();
  const creatingPhase = query.new === "1";
  const nextStart = Math.min(program.durationWeeks || 12, Math.max(...program.workoutRevisions.map((item) => item.endWeek), 0) + 1);
  const nextEnd = Math.min(program.durationWeeks || 12, nextStart + 3);
  const initial: WorkoutProgramDraft = {
    revisionId: creatingPhase ? undefined : revision.id,
    name: program.name,
    description: text(program.description),
    durationWeeks: program.durationWeeks || 1,
    phaseName: creatingPhase ? "Next phase" : revision.phaseName,
    phaseOverview: text(revision.phaseOverview),
    phaseGoal: creatingPhase ? "" : text(revision.phaseGoal),
    phaseStage: creatingPhase ? (nextEnd >= (program.durationWeeks || 12) ? "END" : "MIDDLE") : revision.phaseStage as WorkoutProgramDraft["phaseStage"],
    startWeek: creatingPhase ? nextStart : revision.startWeek,
    endWeek: creatingPhase ? nextEnd : revision.endWeek,
    trackKey: revision.trackKey,
    workouts: revision.templates.map((workout) => ({
      sourceId: creatingPhase ? undefined : workout.logicalId || workout.id,
      name: workout.name,
      dayLabel: workout.dayLabel,
      scheduledDays: workout.scheduledDays,
      sessionFocus: workout.sessionFocus,
      bodyFocus: text(workout.bodyFocus),
      purpose: text(workout.purpose),
      exercises: workout.exercises.map((exercise) => {
        const libraryEntry = exerciseLibrary.find((entry) => entry.name === exercise.movement);
        return { sourceId: creatingPhase ? undefined : exercise.logicalId || exercise.id, movement: exercise.movement, libraryFocus: libraryEntry?.focus || "", libraryRole: libraryEntry?.role || "", sets: text(exercise.sets), reps: text(exercise.reps), target: text(exercise.target), intensity: text(exercise.intensity), intensityDescription: text(exercise.intensityDescription), rest: text(exercise.rest), cues: text(exercise.cues), intent: text(exercise.intent), videoUrl: text(exercise.videoUrl) || text(libraryEntry?.videoUrl), weekOverrides: (exercise.weekOverrides && typeof exercise.weekOverrides === "object" && !Array.isArray(exercise.weekOverrides) ? exercise.weekOverrides : {}) as Record<string, Record<string, string>> };
      }),
    })),
  };

  return <>
    <div className="mb-5"><Link href="/programs" className="text-sm font-bold text-field-forest underline">Workout templates</Link></div>
    <PageHeader eyebrow="WORKOUT TEMPLATE" title={program.name} description={`${program.durationWeeks || 1} weeks · ${revision.templates.length} sessions in this phase`} />
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-y border-field-line py-3"><nav aria-label="Program phases" className="flex flex-wrap gap-2">{program.workoutRevisions.map((item) => <Link key={item.id} href={`/workouts/programs/${program.id}?phase=${item.id}`} className={`rounded-full border px-4 py-2 text-sm font-black ${!creatingPhase && item.id === revision.id ? "border-field-forest bg-field-forest text-white" : "border-field-stone bg-white text-field-forest"}`}>{item.phaseName} · W{item.startWeek}–{item.endWeek} · {item.trackKey}</Link>)}</nav><div className="ml-auto flex flex-wrap items-center gap-2"><Link href="/training-library" className="rounded-lg border border-field-stone bg-white px-4 py-2 text-sm font-black">Training library</Link><Link href={`/workouts/programs/${program.id}?phase=${revision.id}&new=1`} className="rounded-lg bg-field-forest px-4 py-2 text-sm font-black text-white">New phase from selected</Link></div></div>
    <WorkoutProgramEditor
      key={`${program.id}:${revision.id}:${creatingPhase}`}
      programId={program.id}
      initial={initial}
      references={references.map((entry) => ({ type: entry.type, name: entry.name, intent: entry.intent, purpose: text(entry.purpose) }))}
      exerciseLibrary={exerciseLibrary.map((entry) => ({ name: entry.name, focus: entry.focus, role: entry.role, subcategory: text(entry.subcategory), notes: text(entry.notes), cues: text(entry.cues), intent: text(entry.intent), defaultRest: text(entry.defaultRest), defaultIntensity: text(entry.defaultIntensity), defaultTarget: text(entry.defaultTarget), videoUrl: text(entry.videoUrl) }))}
      sessionLibrary={sessionLibrary.map((template) => ({
        id: template.id,
        label: `${template.revision.program.name} · ${template.revision.phaseName} · ${template.name}`,
        workout: {
          name: template.name,
          dayLabel: template.dayLabel,
          scheduledDays: template.scheduledDays,
          sessionFocus: template.sessionFocus,
          bodyFocus: text(template.bodyFocus),
          purpose: text(template.purpose),
          exercises: template.exercises.map((exercise) => {
            const libraryEntry = exerciseLibrary.find((entry) => entry.name === exercise.movement);
            return { movement: exercise.movement, libraryFocus: libraryEntry?.focus || "", libraryRole: libraryEntry?.role || "", sets: text(exercise.sets), reps: text(exercise.reps), target: text(exercise.target), intensity: text(exercise.intensity), intensityDescription: text(exercise.intensityDescription), rest: text(exercise.rest), cues: text(exercise.cues), intent: text(exercise.intent), videoUrl: text(exercise.videoUrl), weekOverrides: (exercise.weekOverrides && typeof exercise.weekOverrides === "object" && !Array.isArray(exercise.weekOverrides) ? exercise.weekOverrides : {}) as Record<string, Record<string, string>> };
          }),
        },
      }))}
    />
  </>;
}
