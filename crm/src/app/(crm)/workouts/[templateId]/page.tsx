import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getViewMode } from "@/lib/view-mode";
import { getClientWorkspaceData, type ClientSavedResult } from "@/lib/client-experience";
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
  const [workspace, libraryEntries] = await Promise.all([
    getClientWorkspaceData({
      organizationId: session.user.organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
      weekNumber: Number.isInteger(requestedWeek) ? requestedWeek : undefined,
    }),
    prisma.exerciseLibraryEntry.findMany({
      where: { organizationId: session.user.organizationId, active: true },
      select: { id: true, name: true, focus: true, role: true, subcategory: true, videoUrl: true },
      orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const { programData } = workspace;
  if (!programData) redirect("/workouts");

  const template = programData.templates.find((item) => item.id === templateId);
  if (!template) notFound();

  const weekNumber =
    Number.isInteger(requestedWeek) && requestedWeek >= 1 && requestedWeek <= programData.durationWeeks
      ? requestedWeek
      : programData.currentWeek;

  const savedSession =
    programData.sessions.find(
      (item) => item.templateId === template.id && item.weekNumber === weekNumber,
    ) || null;

  // Find the most recent prior logged result for each exercise in this template
  const previousResults: Record<string, { weekNumber: number; result: ClientSavedResult }> = {};
  const priorSessions = programData.sessions
    .filter((item) => item.templateId === template.id && item.weekNumber < weekNumber)
    .sort((a, b) => b.weekNumber - a.weekNumber);

  for (const prior of priorSessions) {
    for (const res of prior.results) {
      if (!previousResults[res.exerciseId] && (res.completed || res.load || res.actualReps)) {
        previousResults[res.exerciseId] = { weekNumber: prior.weekNumber, result: res };
      }
    }
  }

  return (
    <ClientWorkoutExperience
      assignmentId={programData.assignmentId}
      weekNumber={weekNumber}
      durationWeeks={programData.durationWeeks}
      phaseName={programData.phaseName}
      template={template}
      savedSession={savedSession}
      previousResults={previousResults}
      canShareOptionalData={Boolean(workspace.client?.optionalCoachingDataOptInAt)}
      exerciseLibrary={libraryEntries}
      initialActive={query.mode === "log"}
    />
  );
}
