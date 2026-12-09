import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { AssignmentCustomizer } from "@/components/AssignmentCustomizer";

function nutritionDefaults(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, item]) => typeof item === "number" || item === null)) as Record<string, number | null>;
}

export default async function AssignmentPage({ params }: { params: Promise<{ clientId: string; assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const { clientId, assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({ where: { id: assignmentId, clientId, program: { organizationId: session.user.organizationId } }, include: {
    client: { select: { firstName: true, lastName: true } },
    overrides: { orderBy: { createdAt: "desc" }, take: 100 },
    program: { include: { routines: { include: { items: { where: { type: "HABIT" }, orderBy: { sortOrder: "asc" } } } }, workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } } } } } } },
  } });
  if (!assignment) notFound();
  const exercises = new Map<string, string>();
  for (const revision of assignment.program.workoutRevisions) for (const template of revision.templates) for (const exercise of template.exercises) exercises.set(exercise.id, `${template.name} · ${exercise.movement}`);
  const habits = assignment.program.routines.flatMap((routine) => routine.items.map((item) => ({ id: item.id, label: `${routine.name} · ${item.title}` })));
  return <><Link href={`/clients/${clientId}`} className="text-sm font-bold underline">Back to athlete</Link><PageHeader eyebrow="ATHLETE PROGRAM" title={`${assignment.client.firstName} ${assignment.client.lastName} · ${assignment.program.name}`} description="Assignment-only changes. The reusable program and athlete baseline stay unchanged."/><AssignmentCustomizer assignmentId={assignment.id} durationWeeks={assignment.program.durationWeeks || 1} nutrition={nutritionDefaults(assignment.program.nutritionDefaults)} habits={habits} exercises={[...exercises].map(([id,label]) => ({ id,label }))} overrides={assignment.overrides.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() }))}/></>;
}
