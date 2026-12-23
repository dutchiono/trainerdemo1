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
  searchParams: Promise<{ week?: string; mode?: string }>;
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
