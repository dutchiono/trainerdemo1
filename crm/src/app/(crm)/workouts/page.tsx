import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { WorkoutAssignmentForm } from "@/components/WorkoutAssignmentForm";
import { ClientTrainingWeek } from "@/components/client/ClientTrainingWeek";
import { getViewMode } from "@/lib/view-mode";
import { buildWeekSlots, getClientWorkspaceData } from "@/lib/client-experience";

export default async function WorkoutsPage({ searchParams }: { searchParams: Promise<{ view?: string; clientId?: string; week?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const organizationId = session.user.organizationId;
  const query = await searchParams;
  const view = await getViewMode(session.user.role);
  const clientPreview = session.user.role !== "CLIENT" && view.clientView;

  if (view.clientView) {
    const { todayKey, programData } = await getClientWorkspaceData({
      organizationId,
      userId: session.user.id,
      role: session.user.role,
      previewClientId: view.previewClientId,
    });

    if (!programData) {
      return (
        <div className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-6">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--c-accent)]">Training</p>
          <h1 className="mt-2 text-2xl font-black">No workout program assigned</h1>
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

    const weeks = Array.from({ length: programData.durationWeeks }, (_, index) => {
      const weekNumber = index + 1;
      return {
        weekNumber,
        slots: buildWeekSlots({
          startsOn: programData.startsOn,
          weekNumber,
          todayKey,
          templates: programData.templates,
          sessions: programData.sessions,
        }),
      };
    });

    const requestedWeek = query.week ? Number(query.week) : NaN;
    const initialWeek =
      Number.isInteger(requestedWeek) && requestedWeek >= 1 && requestedWeek <= programData.durationWeeks
        ? requestedWeek
        : programData.currentWeek;

    return (
      <ClientTrainingWeek
        programName={programData.programName}
        phaseName={programData.phaseName}
        phaseOverview={programData.phaseOverview}
        phaseGoal={programData.phaseGoal}
        initialWeek={initialWeek}
        weeks={weeks}
      />
    );
  }

  const [programs, clients] = await Promise.all([
    prisma.program.findMany({ where: { organizationId, status: "ACTIVE", workoutRevisions: { some: { active: true } } }, include: { workoutRevisions: { where: { active: true }, include: { templates: { select: { id: true } } }, take: 1 }, _count: { select: { assignments: true } } }, orderBy: { name: "asc" } }),
    prisma.client.findMany({ where: { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return <><PageHeader eyebrow="WORKOUTS" title="Workout programs" description="Open a program to manage its workout days and exercises." /><WorkoutAssignmentForm clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} programs={programs.map((program) => ({ id: program.id, name: program.name }))} today={today} defaultClientId={query.clientId} /><div className="overflow-x-auto rounded-2xl border border-[#dce4dc] bg-white"><table className="w-full min-w-[980px] text-left text-sm"><thead className="border-b border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase text-[#69736b]"><tr><th className="p-4">Program</th><th>Phase overview</th><th>Phase goal</th><th>Workouts</th><th>Assignments</th><th></th></tr></thead><tbody>{programs.map((program) => { const revision = program.workoutRevisions[0]; return <tr key={program.id} className="border-b border-[#edf1ed] align-top last:border-0 hover:bg-[#f7faf7]"><td className="p-4"><Link href={`/workouts/programs/${program.id}`} className="font-black text-[#31551f] underline decoration-[#b8d5a4] underline-offset-4">{program.name}</Link><small className="mt-1 block text-[#667068]">{program.durationWeeks || 1} weeks · {revision.phaseName}</small></td><td className="max-w-sm py-4 pr-5">{revision.phaseOverview || "Not set"}</td><td className="max-w-sm py-4 pr-5">{revision.phaseGoal || "Not set"}</td><td className="py-4 pr-5 font-bold">{revision.templates.length}</td><td className="py-4 pr-5 font-bold">{program._count.assignments}</td><td className="py-4 pr-4"><Link href={`/workouts/programs/${program.id}`} className="rounded-lg bg-[#172019] px-3 py-2 font-black text-white">Open program</Link></td></tr>; })}</tbody></table>{!programs.length && <p className="p-6 text-sm text-[#667068]">No workout plan has been imported yet.</p>}</div></>;
}
