import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { WorkoutAssignmentForm } from "@/components/WorkoutAssignmentForm";
import { WorkoutTracker } from "@/components/WorkoutTracker";
import { getViewMode } from "@/lib/view-mode";

function PhaseSummary({ overview, goal }: { overview: string | null; goal: string | null }) {
  return <section className="grid overflow-hidden rounded-2xl border border-[#dce4dc] bg-white md:grid-cols-2"><div className="border-b border-[#dce4dc] p-5 md:border-b-0 md:border-r"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE OVERVIEW</p><p className="mt-2">{overview || "Not set"}</p></div><div className="p-5"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE GOAL</p><p className="mt-2">{goal || "Not set"}</p></div></section>;
}

export default async function WorkoutsPage({ searchParams }: { searchParams: Promise<{ view?: string; clientId?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const organizationId = session.user.organizationId;
  const query = await searchParams;
  const view = await getViewMode(session.user.role);
  const clientPreview = session.user.role !== "CLIENT" && view.clientView;

  if (view.clientView) {
    const assignment = await prisma.programAssignment.findFirst({
      where: { status: "ACTIVE", client: { organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : { id: view.previewClientId || "" }) }, program: { workoutRevisions: { some: { active: true } } } },
      include: { client: { select: { id: true, firstName: true, lastName: true } }, program: { include: { workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, take: 1 } } }, workoutSessions: { include: { results: true } } },
      orderBy: { startsOn: "desc" },
    });
    const revision = assignment?.program.workoutRevisions[0];
    if (!assignment || !revision) return <><PageHeader eyebrow="WORKOUTS" title="No workout program assigned" description={clientPreview ? "Assign a workout program before previewing the client experience." : "Your coach has not assigned an active program yet."} />{clientPreview && <form action="/api/view-mode/trainer"><button className="font-bold text-[#47742c] underline">Return to trainer view</button></form>}</>;
    const templates = revision.templates.map((template) => ({ id: template.id, name: template.name, dayLabel: template.dayLabel, purpose: template.purpose, exercises: template.exercises.map((exercise) => ({ id: exercise.id, movement: exercise.movement, sets: exercise.sets, reps: exercise.reps, target: exercise.target, intensity: exercise.intensity, rest: exercise.rest, cues: exercise.cues, intent: exercise.intent })) }));
    const sessions = assignment.workoutSessions.map((workout) => ({ templateId: workout.workoutTemplateId, weekNumber: workout.weekNumber, status: workout.status, painLevel: workout.painLevel, notes: workout.notes || "", results: workout.results.map((result) => ({ exerciseId: result.workoutExerciseId, completed: result.completed, actualSets: result.actualSets || "", actualReps: result.actualReps || "", load: result.load || "", rpe: result.rpe?.toString() || "", rir: result.rir?.toString() || "", notes: result.notes || "" })) }));
    return <>{clientPreview && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#b8d5a4] bg-[#edf6e7] px-4 py-3 text-sm"><strong>Client preview · {assignment.client.firstName} {assignment.client.lastName}</strong><form action="/api/view-mode/trainer"><button className="font-bold underline">Back to trainer view</button></form></div>}<PageHeader eyebrow="MY WORKOUTS" title={assignment.program.name} description={`${revision.phaseName} · ${assignment.program.durationWeeks || 1} weeks`} /><div className="mb-7"><PhaseSummary overview={revision.phaseOverview} goal={revision.phaseGoal} /></div><WorkoutTracker assignmentId={assignment.id} durationWeeks={assignment.program.durationWeeks || 1} templates={templates} sessions={sessions} /></>;
  }

  const [programs, clients] = await Promise.all([
    prisma.program.findMany({ where: { organizationId, status: "ACTIVE", workoutRevisions: { some: { active: true } } }, include: { workoutRevisions: { where: { active: true }, include: { templates: { select: { id: true } } }, take: 1 }, _count: { select: { assignments: true } } }, orderBy: { name: "asc" } }),
    prisma.client.findMany({ where: { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return <><PageHeader eyebrow="WORKOUTS" title="Workout programs" description="Open a program to manage its workout days and exercises." /><WorkoutAssignmentForm clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} programs={programs.map((program) => ({ id: program.id, name: program.name }))} today={today} defaultClientId={query.clientId} /><div className="overflow-x-auto rounded-2xl border border-[#dce4dc] bg-white"><table className="w-full min-w-[980px] text-left text-sm"><thead className="border-b border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase text-[#69736b]"><tr><th className="p-4">Program</th><th>Phase overview</th><th>Phase goal</th><th>Workouts</th><th>Assignments</th><th></th></tr></thead><tbody>{programs.map((program) => { const revision = program.workoutRevisions[0]; return <tr key={program.id} className="border-b border-[#edf1ed] align-top last:border-0 hover:bg-[#f7faf7]"><td className="p-4"><Link href={`/workouts/programs/${program.id}`} className="font-black text-[#31551f] underline decoration-[#b8d5a4] underline-offset-4">{program.name}</Link><small className="mt-1 block text-[#667068]">{program.durationWeeks || 1} weeks · {revision.phaseName}</small></td><td className="max-w-sm py-4 pr-5">{revision.phaseOverview || "Not set"}</td><td className="max-w-sm py-4 pr-5">{revision.phaseGoal || "Not set"}</td><td className="py-4 pr-5 font-bold">{revision.templates.length}</td><td className="py-4 pr-5 font-bold">{program._count.assignments}</td><td className="py-4 pr-4"><Link href={`/workouts/programs/${program.id}`} className="rounded-lg bg-[#172019] px-3 py-2 font-black text-white">Open program</Link></td></tr>; })}</tbody></table>{!programs.length && <p className="p-6 text-sm text-[#667068]">No workout plan has been imported yet.</p>}</div></>;
}
