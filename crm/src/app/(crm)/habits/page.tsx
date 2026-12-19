import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ProgramRoutineManager } from "@/components/ProgramRoutineManager";
import { ProgramForm } from "@/components/ProgramForm";

export default async function HabitsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/coaching");
  const programs = await prisma.program.findMany({
    where: {
      organizationId: session.user.organizationId,
      kind: "HABIT",
      status: { in: ["DRAFT", "ACTIVE"] },
    },
    select: {
      id: true,
      name: true,
      durationWeeks: true,
      routines: {
        select: {
          id: true,
          programId: true,
          name: true,
          dayOffset: true,
          notes: true,
          items: {
            where: { type: "HABIT" },
            select: { id: true, title: true, target: true, instructions: true },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: { dayOffset: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });
  return (
    <>
      <PageHeader
        eyebrow="PROGRAMMING"
        title="Habit templates"
        description="Build reusable habit schedules and targets for client programs."
      />
      <ProgramForm kind="Habit" />
      <ProgramRoutineManager
        type="HABIT"
        programs={programs.map((program) => ({
          ...program,
          durationWeeks: program.durationWeeks || 1,
        }))}
      />
    </>
  );
}
