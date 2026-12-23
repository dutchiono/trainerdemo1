import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData } from "@/lib/client-experience";
import { priorWorkoutResults } from "@/lib/workout-history";
import { ClientWorkoutExperience } from "@/components/client/ClientWorkoutExperience";

export default async function ClientWorkoutDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ templateId: string }>;
  searchParams: Promise<{ week?: string; mode?: string; date?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/workouts");

  const [{ templateId }, query] = await Promise.all([params, searchParams]);
  const date = query.date;
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date+"T12:00:00Z")) || new Date(date+"T12:00:00Z").toISOString().slice(0,10)!==date)) notFound();
  const requestedWeek = query.week ? Number(query.week) : NaN;
  const hasRequestedWeek = Number.isInteger(requestedWeek) && requestedWeek >= 1;
  const [workspace, libraryEntries] = await Promise.all([
    getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
      weekNumber: hasRequestedWeek ? requestedWeek : undefined,
      includeWorkoutHistory: !date,
      workoutPreviewDate: date,
    }),
    prisma.exerciseLibraryEntry.findMany({
      where: { organizationId: session.user.organizationId, active: true },
      select: { id: true, name: true, focus: true, role: true, subcategory: true, videoUrl: true },
      orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  // Explicit calendar-date visits are read-only. The effective owner is
  // resolved on the server for the authenticated athlete and that date.
  // A query string cannot redirect logging into someone else's or a
  // superseded/future plan, nor select a workout not scheduled for that day.
  if (date) {
    const preview=workspace.workoutPreview;
    const workout=preview?.slot?.workouts.find(item=>item.template.id===templateId);
    if(!preview || !workout) notFound();
    return <div className="space-y-4">
      <Link href="/workouts" className="text-sm font-bold underline">Back to Training</Link>
      <section className="rounded-2xl bg-field-forest p-5 text-white">
        <p className="text-xs font-bold uppercase">{preview.programName} · {preview.phaseName}</p>
        <h1 className="mt-2 text-2xl font-black">{workout.template.name}</h1>
        <p className="text-sm">Week {workout.weekNumber} · {date}</p>
        <p className="mt-2 text-sm">{workout.status==="COMPLETED" ? "Completed" : workout.status==="IN_PROGRESS" ? "In progress" : workout.status==="SKIPPED" ? "Skipped" : workout.status==="MISSED" ? "Missed" : "Scheduled"} · Read-only schedule</p>
      </section>
      {workout.template.purpose && <p className="text-sm">{workout.template.purpose}</p>}
      <section aria-label="Workout exercises" className="space-y-2">
        {workout.template.exercises.map(exercise=><div key={exercise.id} className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4">
          <h2 className="font-black">{exercise.movement}</h2>
          <p className="text-sm text-[var(--c-muted)]">{[exercise.sets && exercise.sets+" sets",exercise.reps && exercise.reps+" reps",exercise.target].filter(Boolean).join(" · ")}</p>
        </div>)}
      </section>
      {workout.session && <section aria-label="Saved workout log" className="space-y-2 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4">
        <h2 className="font-black">Saved workout log</h2>
        {workout.session.results.map(result=><p key={result.exerciseId} className="text-sm">{workout.template.exercises.find(exercise=>exercise.id===result.exerciseId)?.movement||"Exercise"} · {[result.actualSets&&result.actualSets+" sets",result.actualReps&&result.actualReps+" reps",result.load,result.completed&&"done"].filter(Boolean).join(" · ")||"Not logged"}</p>)}
      </section>}
    </div>;
  }
  const { programData } = workspace;
  if (!programData?.workoutAssignmentId) redirect("/workouts");

  const template = programData.templates.find((item) => item.id === templateId);
  if (!template) notFound();

  const weekNumber =
    hasRequestedWeek
      ? Math.min(requestedWeek, programData.durationWeeks)
      : programData.currentWeek;

  const savedSession =
    programData.sessions.find(
      (item) => item.templateId === template.id && item.weekNumber === weekNumber,
    ) || null;

  const linkedHistory = programData.workoutHistoryIdentity;
  const previousResults = priorWorkoutResults(programData.sessions, template.id, weekNumber, linkedHistory ? {...linkedHistory,currentExerciseIds:template.exercises.map(e=>e.id)} : undefined);
  const initialActive = query.mode === "log" && savedSession?.status !== "COMPLETED";

  return (
    <ClientWorkoutExperience
      key={`${programData.workoutAssignmentId}:${template.id}:${weekNumber}:${query.mode === "log"}`}
      assignmentId={programData.assignmentId}
      weekNumber={weekNumber}
      durationWeeks={programData.durationWeeks}
      phaseName={programData.phaseName}
      template={template}
      savedSession={savedSession}
      previousResults={previousResults}
      canShareOptionalData={Boolean(workspace.client?.optionalCoachingDataOptInAt)}
      exerciseLibrary={libraryEntries}
      initialActive={initialActive}
    />
  );
}
