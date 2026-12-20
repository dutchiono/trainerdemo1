import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { CreateWorkoutProgram } from "@/components/CreateWorkoutProgram";
import { ClientTrainingWeek } from "@/components/client/ClientTrainingWeek";
import { getViewMode } from "@/lib/view-mode";
import {
  buildWeekSlots,
  getClientWorkspaceData,
} from "@/lib/client-experience";

export default async function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; week?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const organizationId = session.user.organizationId;
  const query = await searchParams;
  const view = await getViewMode(session.user.role);
  const clientPreview = session.user.role !== "CLIENT" && view.clientView;

  if (view.clientView) {
    const requestedWeek = query.week ? Number(query.week) : NaN;
    const { todayKey, programData } = await getClientWorkspaceData({
      organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
      weekNumber: Number.isInteger(requestedWeek) ? requestedWeek : undefined,
    });

    if (!programData) {
      return (
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">
            Training
          </p>
          <h1 className="mt-2 text-2xl font-black">
            No workout program assigned
          </h1>
          <p className="mt-2 text-sm text-[var(--c-muted)]">
            {clientPreview
              ? "Assign a workout program before previewing the client experience."
              : "Your coach has not assigned an active program yet."}
          </p>
          {clientPreview && (
            <form action="/api/view-mode/trainer" className="mt-4">
              <button className="rounded-full bg-[var(--c-accent-soft)] px-4 py-2 text-xs font-bold text-[var(--c-accent-text)]">
                Return to trainer view
              </button>
            </form>
          )}
        </div>
      );
    }

    const initialWeek =
      Number.isInteger(requestedWeek) &&
      requestedWeek >= 1 &&
      requestedWeek <= programData.durationWeeks
        ? requestedWeek
        : programData.currentWeek;
    const slots = initialWeek === programData.currentWeek ? programData.currentWeekSlots : buildWeekSlots({
      startsOn: programData.startsOn,
      weekNumber: initialWeek,
      todayKey,
      templates: programData.templates,
      sessions: programData.sessions,
    });

    return (
      <ClientTrainingWeek
        programName={programData.programName}
        phaseName={programData.phaseName}
        phaseOverview={programData.phaseOverview}
        phaseGoal={programData.phaseGoal}
        weekNumber={initialWeek}
        totalWeeks={programData.durationWeeks}
        slots={slots}
      />
    );
  }

  const programs = await prisma.program.findMany({
      where: {
        organizationId,
        status: { in: ["DRAFT", "ACTIVE"] },
        workoutRevisions: { some: { active: true } },
      },
      include: {
        workoutRevisions: {
          where: { active: true },
          include: { templates: { select: { id: true } } },
          take: 1,
        },
        _count: { select: { assignments: true } },
      },
      orderBy: [{ status: "asc" }, { name: "asc" }],
    });
  return (
    <>
      <PageHeader
        eyebrow="WORKOUTS"
        title="Workout programs"
        description="Create reusable workout templates and edit their phases, sessions, and exercises."
      />
      <div className="mb-6">
        <CreateWorkoutProgram
          sources={programs.map((program) => ({
            id: program.id,
            name: program.name,
            durationWeeks: program.durationWeeks || 1,
          }))}
        />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-field-line bg-white">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b border-field-line bg-field-mist text-xs uppercase text-field-muted">
            <tr>
              <th className="p-4">Program</th>
              <th>Phase overview</th>
              <th>Phase goal</th>
              <th>Workouts</th>
              <th>Assignments</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {programs.map((program) => {
              const revision = program.workoutRevisions[0];
              return (
                <tr
                  key={program.id}
                  className="border-b border-field-line align-top last:border-0 hover:bg-field-mist"
                >
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/workouts/programs/${program.id}`}
                        className="font-black text-field-forest underline decoration-[#BDB2A1] underline-offset-4"
                      >
                        {program.name}
                      </Link>
                      {program.status === "DRAFT" && (
                        <span className="rounded-full bg-field-surface-muted px-2 py-0.5 text-[10px] font-black uppercase text-field-muted">
                          Draft
                        </span>
                      )}
                    </div>
                    <small className="mt-1 block text-field-muted">
                      {program.durationWeeks || 1} weeks · {revision.phaseName}
                    </small>
                  </td>
                  <td className="max-w-sm py-4 pr-5">
                    {revision.phaseOverview || "Not set"}
                  </td>
                  <td className="max-w-sm py-4 pr-5">
                    {revision.phaseGoal || "Not set"}
                  </td>
                  <td className="py-4 pr-5 font-bold">
                    {revision.templates.length}
                  </td>
                  <td className="py-4 pr-5 font-bold">
                    {program._count.assignments}
                  </td>
                  <td className="py-4 pr-4">
                    <Link
                      href={`/workouts/programs/${program.id}`}
                      className="rounded-lg bg-field-forest px-3 py-2 font-black text-white"
                    >
                      {program.status === "DRAFT"
                        ? "Continue building"
                        : "Open program"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!programs.length && (
          <p className="p-6 text-sm text-field-muted">
            No programs yet. Create the first one above.
          </p>
        )}
      </div>
    </>
  );
}
