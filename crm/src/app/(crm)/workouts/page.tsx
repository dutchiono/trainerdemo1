import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { WorkoutAssignmentForm } from "@/components/WorkoutAssignmentForm";
import { WorkoutTracker } from "@/components/WorkoutTracker";
import { getViewMode } from "@/lib/view-mode";

type GuideEntry = { id: string; type: "SESSION_FOCUS" | "INTENSITY"; name: string; intent: string; purpose: string | null };

function ProgramGuide({ overview, goal, entries }: { overview: string | null; goal: string | null; entries: GuideEntry[] }) {
  const focus = entries.filter((entry) => entry.type === "SESSION_FOCUS");
  const intensity = entries.filter((entry) => entry.type === "INTENSITY");
  const table = (title: string, rows: GuideEntry[]) => <section className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><h3 className="border-b border-[#dce4dc] bg-[#eef2ee] px-4 py-3 font-black">{title}</h3><div className="divide-y divide-[#e4eae4]">{rows.map((entry) => <div key={entry.id} className="grid gap-1 px-4 py-3 text-sm md:grid-cols-[130px_1fr_220px]"><strong className="uppercase">{entry.name}</strong><span>{entry.intent}</span><span className="font-semibold text-[#536057]">{entry.purpose}</span></div>)}</div></section>;
  return <div className="mb-7 space-y-4"><section className="grid overflow-hidden rounded-2xl border border-[#dce4dc] bg-white md:grid-cols-2"><div className="border-b border-[#dce4dc] p-5 md:border-b-0 md:border-r"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE OVERVIEW</p><p className="mt-2">{overview}</p></div><div className="p-5"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">PHASE GOAL</p><p className="mt-2">{goal}</p></div></section><div className="grid gap-4 xl:grid-cols-2">{table("Focus of sessions", focus)}{table("Intensity reference", intensity)}</div></div>;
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
      include: { client: { select: { id: true, firstName: true, lastName: true } }, program: { include: { workoutRevisions: { where: { active: true }, include: { guideEntries: { orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }, templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, take: 1 } } }, workoutSessions: { include: { results: true } } },
      orderBy: { startsOn: "desc" },
    });
    const revision = assignment?.program.workoutRevisions[0];
    if (!assignment || !revision) return <><PageHeader eyebrow="WORKOUTS" title="No workout program assigned" description={clientPreview ? "Assign a workout program before previewing the client experience." : "Your coach has not assigned an active program yet."} />{clientPreview && <form action="/api/view-mode/trainer"><button className="font-bold text-[#47742c] underline">Return to trainer view</button></form>}</>;
    const templates = revision.templates.map((template) => ({ id: template.id, name: template.name, dayLabel: template.dayLabel, purpose: template.purpose, exercises: template.exercises.map((exercise) => ({ id: exercise.id, movement: exercise.movement, sets: exercise.sets, reps: exercise.reps, target: exercise.target, intensity: exercise.intensity, rest: exercise.rest, cues: exercise.cues, intent: exercise.intent })) }));
    const sessions = assignment.workoutSessions.map((workout) => ({ templateId: workout.workoutTemplateId, weekNumber: workout.weekNumber, status: workout.status, painLevel: workout.painLevel, notes: workout.notes || "", results: workout.results.map((result) => ({ exerciseId: result.workoutExerciseId, completed: result.completed, actualSets: result.actualSets || "", actualReps: result.actualReps || "", load: result.load || "", rpe: result.rpe?.toString() || "", rir: result.rir?.toString() || "", notes: result.notes || "" })) }));
    return <>{clientPreview && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#b8d5a4] bg-[#edf6e7] px-4 py-3 text-sm"><strong>Client preview · {assignment.client.firstName} {assignment.client.lastName}</strong><form action="/api/view-mode/trainer"><button className="font-bold underline">Back to trainer view</button></form></div>}<PageHeader eyebrow="MY WORKOUTS" title={assignment.program.name} description={`${revision.phaseName} · ${assignment.program.durationWeeks || 1} weeks`} /><ProgramGuide overview={revision.phaseOverview} goal={revision.phaseGoal} entries={revision.guideEntries} /><WorkoutTracker assignmentId={assignment.id} durationWeeks={assignment.program.durationWeeks || 1} templates={templates} sessions={sessions} /></>;
  }

  const [programs, clients] = await Promise.all([
    prisma.program.findMany({ where: { organizationId, status: "ACTIVE", workoutRevisions: { some: { active: true } } }, include: { workoutRevisions: { where: { active: true }, include: { guideEntries: { orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }, templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } }, take: 1 }, _count: { select: { assignments: true } } }, orderBy: { name: "asc" } }),
    prisma.client.findMany({ where: { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return <><PageHeader eyebrow="WORKOUTS" title="Workout programs" description="Build programs, assign them to clients, and preview the client experience." /><WorkoutAssignmentForm clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} programs={programs.map((program) => ({ id: program.id, name: program.name }))} today={today} defaultClientId={query.clientId} />{programs.map((program) => {
    const revision = program.workoutRevisions[0];
    return <section key={program.id} className="mb-7"><div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-black">{program.name}</h2><p className="text-sm text-[#667068]">{program.durationWeeks} weeks · {revision.templates.length} workout templates · {program._count.assignments} assignments</p></div><div className="flex gap-2"><Link href={`/workouts/programs/${program.id}`} className="rounded-lg bg-[#172019] px-3 py-2 text-sm font-black text-white">Edit program</Link><form action="/api/view-mode/client"><button className="rounded-lg border border-[#91a494] bg-white px-3 py-2 text-sm font-black">Open client view</button></form></div></div><ProgramGuide overview={revision.phaseOverview} goal={revision.phaseGoal} entries={revision.guideEntries} /><div className="grid gap-4 xl:grid-cols-2">{revision.templates.map((template) => <article key={template.id} className="overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="border-b border-[#e4eae4] p-5"><p className="text-xs font-black tracking-widest text-[#5b8c3a]">{template.dayLabel} · {template.sessionFocus}</p><h3 className="mt-1 text-xl font-black">{template.bodyFocus}</h3><p className="text-sm text-[#667068]">{template.purpose}</p></div><div className="divide-y divide-[#edf1ed]">{template.exercises.map((exercise) => <details key={exercise.id} className="p-4"><summary className="cursor-pointer list-none"><strong>{exercise.movement}</strong><span className="mt-1 block text-sm text-[#667068]">{[exercise.sets && `${exercise.sets} sets`, exercise.reps && `${exercise.reps} reps`, exercise.target, exercise.intensity, exercise.rest && `${exercise.rest} rest`].filter(Boolean).join(" · ")}</span></summary><div className="mt-3 space-y-2 text-sm">{exercise.cues && <p><strong>Cues:</strong> {exercise.cues}</p>}{exercise.intent && <p><strong>Intent:</strong> {exercise.intent}</p>}</div></details>)}</div></article>)}</div></section>;
  })}{!programs.length && <p className="rounded-2xl border border-[#dce4dc] bg-white p-6 text-sm text-[#667068]">No workout plan has been imported yet.</p>}</>;
}
