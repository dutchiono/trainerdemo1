import Link from "next/link";
import { occurrenceSession, workoutSourceDay } from "@/lib/workout-occurrence";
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
  searchParams: Promise<{ week?: string; day?: string; mode?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (!view.clientView) redirect("/workouts");

  const [{ templateId }, query] = await Promise.all([params, searchParams]);
  const requestedWeek = query.week ? Number(query.week) : NaN;
  const hasRequestedWeek = Number.isInteger(requestedWeek) && requestedWeek >= 1;
  const [workspace, libraryEntries] = await Promise.all([
    getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
      weekNumber: hasRequestedWeek ? requestedWeek : undefined,
      includeWorkoutHistory: true,
    }),
    prisma.exerciseLibraryEntry.findMany({
      where: { organizationId: session.user.organizationId, active: true },
      select: { id: true, name: true, focus: true, role: true, subcategory: true, videoUrl: true },
      orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const { programData } = workspace;
  if (!programData?.workoutAssignmentId) redirect("/workouts");

  const template = programData.templates.find((item) => item.id === templateId);
  if (!template) notFound();

  const weekNumber =
    hasRequestedWeek
      ? Math.min(requestedWeek, programData.durationWeeks)
      : programData.currentWeek;

  const requestedDay = query.day == null ? undefined : Number(query.day);
  const sourceDayNumber = workoutSourceDay(template.scheduledDays, requestedDay);
  if (sourceDayNumber == null) {
    if (query.day != null || !template.scheduledDays.length) notFound();
    const labels = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    return <section className="space-y-4 rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
      <h1 className="text-xl font-black">{template.name}</h1>
      <p className="text-sm text-[var(--c-muted)]">Choose which scheduled day you want to view or log.</p>
      {template.scheduledDays.map(day=><Link key={day} className="block rounded-xl border border-[var(--c-border)] p-3 font-bold" href={`/workouts/${template.id}?week=${weekNumber}&day=${day}${query.mode==="log"?"&mode=log":""}`}>{labels[day-1]}</Link>)}
      <Link href="/workouts" className="text-sm font-bold underline">Back to training week</Link>
    </section>;
  }
  const savedSession = occurrenceSession(
    programData.sessions.filter(item=>item.templateId===template.id&&item.weekNumber===weekNumber),
    template.scheduledDays, sourceDayNumber,
  );

  const linkedHistory = programData.workoutHistoryIdentity;
  const previousResults = priorWorkoutResults(programData.sessions, template.id, weekNumber, linkedHistory ? {...linkedHistory,currentExerciseIds:template.exercises.map(e=>e.id)} : undefined);
  const initialActive = query.mode === "log" && savedSession?.status !== "COMPLETED";

  return (
    <ClientWorkoutExperience
      key={`${programData.workoutAssignmentId}:${template.id}:${weekNumber}:${sourceDayNumber}:${query.mode === "log"}`}
      assignmentId={programData.workoutAssignmentId}
      weekNumber={weekNumber}
      sourceDayNumber={sourceDayNumber}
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
