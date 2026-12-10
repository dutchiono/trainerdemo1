import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ClientProgramForm } from "@/components/WorkoutAssignmentForm";
import { ClientProgramStatusButton } from "@/components/ClientProgramStatusButton";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import {
  computeCurrentProgramWeek,
  zonedDateKey,
} from "@/lib/client-experience";

export default async function ClientEditorPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const organizationId = session.user.organizationId;
  const [organization, clients, programs, assignments] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    }),
    prisma.client.findMany({
      where: { organizationId, status: { in: ["LEAD", "ACTIVE", "PAUSED"] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.program.findMany({
      where: { organizationId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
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
      where: { program: { organizationId } },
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
        title="Client program editor"
        description="Combine workout, nutrition, and habit templates for a client, then edit that client’s calendar and overrides."
      />
      <ClientProgramForm
        clients={clients.map((client) => ({
          id: client.id,
          name: `${client.firstName} ${client.lastName}`,
        }))}
        workoutPrograms={programs
          .filter((program) =>
            program.workoutRevisions.some(
              (revision) => revision.templates.length > 0,
            ),
          )
          .map(({ id, name }) => ({ id, name }))}
        nutritionPrograms={programs
          .filter(
            (program) =>
              program.nutritionDefaults ||
              program.routines.some((routine) =>
                routine.items.some((item) => item.type === "NUTRITION"),
              ),
          )
          .map(({ id, name }) => ({ id, name }))}
        habitPrograms={programs
          .filter((program) =>
            program.routines.some((routine) =>
              routine.items.some((item) => item.type === "HABIT"),
            ),
          )
          .map(({ id, name }) => ({ id, name }))}
        today={todayKey}
      />
      <div className="overflow-x-auto border-y border-[#D9D5CC]">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-[#6B665E]">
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
              const currentWeek =
                computeCurrentProgramWeek(
                  assignment.startsOn,
                  todayKey,
                  assignment.program.durationWeeks || 1,
                ) + assignment.weekOffset;
              return (
                <tr
                  key={assignment.id}
                  className="border-t border-[#E7E4DC] align-top"
                >
                  <td className="py-3 pr-4">
                    <Link
                      href={`/clients/${assignment.client.id}`}
                      className="font-black underline"
                    >
                      {assignment.client.firstName} {assignment.client.lastName}
                    </Link>
                  </td>
                  <td className="py-3 pr-4">
                    <strong>{assignment.status}</strong>
                    <small className="block text-[#6B665E]">
                      {assignment.endsOn
                        ? `Ended ${assignment.endsOn.toLocaleDateString()}`
                        : "Current"}
                    </small>
                    <ClientProgramStatusButton
                      assignmentId={assignment.id}
                      active={assignment.status === "ACTIVE"}
                    />
                  </td>
                  <td className="py-3 pr-4">
                    <strong>{sources.join(" + ")}</strong>
                    <small className="block text-[#6B665E]">
                      {assignment.trackKey}
                    </small>
                  </td>
                  <td className="py-3 pr-4">
                    Week{" "}
                    {Math.min(
                      currentWeek,
                      assignment.program.durationWeeks || 1,
                    )}{" "}
                    of {assignment.program.durationWeeks || 1}
                    <small className="block text-[#6B665E]">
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
                    <Link
                      href={`/clients/${assignment.client.id}/programs/${assignment.id}`}
                      className="rounded-lg bg-[#2A2926] px-3 py-2 font-bold text-white"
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
          <p className="py-6 text-sm text-[#6B665E]">
            No client programs assigned yet.
          </p>
        )}
      </div>
    </>
  );
}
