import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { CreateWorkoutProgram } from "@/components/CreateWorkoutProgram";
import { PageHeader } from "@/components/PageHeader";

export async function TrainerWorkoutPrograms({ organizationId }: { organizationId: string }) {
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
      <div className="overflow-x-auto rounded-2xl border border-[#D9D5CC] bg-white">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b border-[#D9D5CC] bg-[#F6F6F2] text-xs uppercase text-[#6B665E]">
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
                <tr key={program.id} className="border-b border-[#E7E4DC] align-top last:border-0 hover:bg-[#F6F6F2]">
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Link href={`/workouts/programs/${program.id}`} className="font-black text-[#2A2926] underline decoration-[#BDB2A1] underline-offset-4">
                        {program.name}
                      </Link>
                      {program.status === "DRAFT" && <span className="rounded-full bg-[#EAE6DD] px-2 py-0.5 text-[10px] font-black uppercase text-[#6B665E]">Draft</span>}
                    </div>
                    <small className="mt-1 block text-[#6B665E]">{program.durationWeeks || 1} weeks · {revision.phaseName}</small>
                  </td>
                  <td className="max-w-sm py-4 pr-5">{revision.phaseOverview || "Not set"}</td>
                  <td className="max-w-sm py-4 pr-5">{revision.phaseGoal || "Not set"}</td>
                  <td className="py-4 pr-5 font-bold">{revision.templates.length}</td>
                  <td className="py-4 pr-5 font-bold">{program._count.assignments}</td>
                  <td className="py-4 pr-4">
                    <Link href={`/workouts/programs/${program.id}`} className="rounded-lg bg-[#2A2926] px-3 py-2 font-black text-white">
                      {program.status === "DRAFT" ? "Continue building" : "Open program"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!programs.length && <p className="p-6 text-sm text-[#6B665E]">No programs yet. Create the first one above.</p>}
      </div>
    </>
  );
}
