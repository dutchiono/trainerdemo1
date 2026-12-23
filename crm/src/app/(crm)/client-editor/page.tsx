import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { markedTestAthleteIds } from "@/lib/test-athlete-roster";
import { availableTestAthletes, mayManageTestAthletes } from "@/lib/test-athlete-access";
import { PageHeader } from "@/components/PageHeader";
import { ClientProgramForm } from "@/components/WorkoutAssignmentForm";
import { ClientProgramStatusButton } from "@/components/ClientProgramStatusButton";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import {
  zonedDateKey,
  addDays, isoDayOfWeek,
} from "@/lib/client-experience";
import { pillarWeek, pillarDuration, assignmentDay } from "@/lib/effective-assignments";

export default async function ClientEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ testAccount?: string | string[] }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const organizationId = session.user.organizationId;
  const canManagePrograms = ["OWNER","ADMIN","TRAINER"].includes(session.user.role);
  const { testAccount } = await searchParams;
  let fixture: Awaited<ReturnType<typeof availableTestAthletes>>[number] | null = null;
  if (testAccount !== undefined) {
    if (typeof testAccount !== "string" || !testAccount || !(await mayManageTestAthletes(session.user))) notFound();
    [fixture] = await availableTestAthletes(prisma, organizationId, testAccount);
    if (!fixture) notFound();
  }
  const testIds = fixture ? [] : await markedTestAthleteIds(organizationId);
  const [organization, clients, programs, assignments] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    }),
    fixture ? Promise.resolve([{ id: fixture.id, firstName: fixture.firstName, lastName: "" }]) : prisma.client.findMany({
      where: { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] }, ...(session.user.role==="TRAINER"?{assignedTrainerId:session.user.id}:{}), ...(testIds.length ? { id: { notIn: testIds } } : {}) },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.program.findMany({
      where: { organizationId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        kind: true,
        durationWeeks: true,
        nutritionDefaults: true,
        workoutRevisions: {
          where: { active: true },
          select: { templates: { select: { id: true }, take: 1 } },
        },
        routines: { select: { items: { select: { type: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.programAssignment.findMany({
      where: { program: { organizationId }, ...(session.user.role==="TRAINER"?{client:{assignedTrainerId:session.user.id}}:{}), ...(fixture ? { clientId: fixture.id } : testIds.length ? { clientId: { notIn: testIds } } : {}) },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        program: {
          select: {
            id: true,
            name: true,
            durationWeeks: true,
            routines: { select: { items: { select: { type: true } } } },
          },
        },
        nutritionProgram: {
          select: {
            id: true,
            name: true,
            nutritionDefaults: true,
            durationWeeks: true,
            routines: {
              select: {
                items: { where: { type: "NUTRITION" }, select: { id: true } },
              },
            },
          },
        },
        habitProgram: {
          select: {
            id: true,
            name: true,
            durationWeeks: true,
            routines: {
              select: {
                items: { where: { type: "HABIT" }, select: { id: true } },
              },
            },
          },
        },
        _count: {
          select: {
            overrides: true,
            workoutSessions: true,
            coachingDayMoves: true,
          },
        },
      },
      orderBy: [
        { status: "asc" },
        { client: { lastName: "asc" } },
        { startsOn: "desc" },
      ],
    }),
  ]);
  const todayKey = zonedDateKey(new Date(), organization.timezone);
  return (
    <>
      <PageHeader
        eyebrow="PROGRAMMING"
        title={fixture ? "Assign test program" : "Client programs"}
        description={fixture
          ? "Choose existing workout, nutrition, or habit templates for this test athlete. No real client receives this assignment."
          : "Assign workout, nutrition, and habit templates, then manage each client’s live version."}
      />
      {fixture && <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="break-words rounded border border-field-line bg-white px-3 py-2 text-sm font-bold text-field-forest">
          Test athlete · {fixture.firstName}
        </span>
        <Link href="/test-accounts" className="font-semibold text-field-forest underline">Back to test accounts</Link>
      </div>}
      {canManagePrograms && <ClientProgramForm
        defaultClientId={fixture?.id}
        testAccountId={fixture?.id}
        clients={clients.map((client) => ({
          id: client.id,
          name: `${client.firstName} ${client.lastName}`.trim(),
        }))}
        workoutPrograms={programs
          .filter((program) =>
            program.kind === "WORKOUT" && program.workoutRevisions.some(
              (revision) => revision.templates.length > 0,
            ),
          )
          .map(({ id, name, durationWeeks }) => ({ id, name, durationWeeks }))}
        nutritionPrograms={programs
          .filter(
            (program) =>
              program.kind === "NUTRITION",
          )
          .map(({ id, name, durationWeeks }) => ({ id, name, durationWeeks }))}
        habitPrograms={programs
          .filter((program) => program.kind === "HABIT")
          .map(({ id, name, durationWeeks }) => ({ id, name, durationWeeks }))}
        today={addDays(todayKey,-(isoDayOfWeek(todayKey)%7))}
      />}
      <div className="overflow-x-auto border-y border-field-line">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-field-muted">
              <th className="py-3">Client</th>
              <th>Status</th>
              <th>Assigned program</th>
              <th>Calendar</th>
              <th>Includes</th>
              <th>Client changes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((assignment) => {
              const snapshot = parseAssignmentSnapshot(
                assignment.templateSnapshot,
              );
              const sources = [
                assignment.workoutEnabled
                  ? `Workout: ${snapshot?.workout?.name || assignment.program.name}`
                  : null,
                snapshot?.nutrition?.name || assignment.nutritionProgram?.name
                  ? `Nutrition: ${snapshot?.nutrition?.name || assignment.nutritionProgram?.name}`
                  : null,
                snapshot?.habits?.name || assignment.habitProgram?.name
                  ? `Habits: ${snapshot?.habits?.name || assignment.habitProgram?.name}`
                  : null,
              ].filter(Boolean);
              const currentWeek = Math.max(1,pillarWeek(assignment,todayKey));
              const duration = Math.max(...([assignment.workoutEnabled ? "WORKOUT" : null, assignment.nutritionProgramId ? "NUTRITION" : null, assignment.habitProgramId ? "HABIT" : null] as const).flatMap(kind=>kind ? [pillarDuration(assignment,kind)] : []),1);
              return (
                <tr
                  key={assignment.id}
                  className="border-t border-field-line align-top"
                >
                  <td className="py-3 pr-4">
                    {fixture ? <strong>{fixture.firstName}</strong> : <Link
                      href={`/clients/${assignment.client.id}`}
                      className="font-black underline"
                    >
                      {assignment.client.firstName} {assignment.client.lastName}
                    </Link>}
                  </td>
                  <td className="py-3 pr-4">
                    <strong>{assignment.status}</strong>
                    <small className="block text-field-muted">
                      {assignment.endsOn
                        ? `Ended ${assignment.endsOn.toLocaleDateString()}`
                        : assignmentDay(assignment.startsOn)>todayKey ? "Upcoming" : "Assigned"}
                    </small>
                    {canManagePrograms && <ClientProgramStatusButton
                      assignmentId={assignment.id}
                      active={assignment.status === "ACTIVE"}
                    />}
                  </td>
                  <td className="py-3 pr-4">
                    <strong>{sources.join(" + ")}</strong>
                    <small className="block text-field-muted">
                      {assignment.trackKey}
                    </small>
                  </td>
                  <td className="py-3 pr-4">
                    Week{" "}
                    {Math.min(
                      currentWeek,
                      duration,
                    )}{" "}
                    of {duration}
                    <small className="block text-field-muted">
                      Started {assignment.startsOn.toLocaleDateString()}
                    </small>
                  </td>
                  <td className="py-3 pr-4">
                    {[
                      assignment.workoutEnabled && "Workout",
                      assignment.nutritionProgram && "Nutrition",
                      assignment.habitProgram && "Habits",
                    ]
                      .filter(Boolean)
                      .join(" + ")}
                  </td>
                  <td className="py-3 pr-4">
                    {assignment._count.overrides} overrides ·{" "}
                    {assignment._count.coachingDayMoves} moved days ·{" "}
                    {assignment._count.workoutSessions} logs
                  </td>
                  <td className="py-3 text-right">
                    {canManagePrograms && !fixture && <Link href={`/clients/${assignment.client.id}#client-management`} className="mb-2 block font-bold underline">Assign another program / coach</Link>}
                    <Link
                      href={`/clients/${assignment.client.id}/programs/${assignment.id}`}
                      className="rounded-lg bg-field-forest px-3 py-2 font-bold text-white"
                    >
                      Edit client program
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {assignments.length === 0 && (
          <p className="py-6 text-sm text-field-muted">
            No client programs assigned yet.
          </p>
        )}
      </div>
    </>
  );
}
