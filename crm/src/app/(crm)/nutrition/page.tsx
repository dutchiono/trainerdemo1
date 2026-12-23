import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ProgramRoutineManager } from "@/components/ProgramRoutineManager";
import { getCoachAthleteNutritionTargets } from "@/lib/client-experience";
import { ProgramForm } from "@/components/ProgramForm";

function nutritionDefaults(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter(([, item]) => typeof item === "number" || item === null));
}

export default async function NutritionPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/coaching");
  const organizationId = session.user.organizationId;
  const [programs, clients, organization] = await Promise.all([
    prisma.program.findMany({
      where: {
        organizationId,
        kind: "NUTRITION",
        status: { in: ["DRAFT", "ACTIVE"] },
      },
      select: {
        id: true,
        name: true,
        durationWeeks: true,
        nutritionDefaults: true,
        routines: {
          select: {
            id: true,
            programId: true,
            name: true,
            dayOffset: true,
            notes: true,
            items: {
              where: { type: "NUTRITION" },
              select: {
                id: true,
                title: true,
                target: true,
                instructions: true,
              },
              orderBy: { sortOrder: "asc" },
            },
          },
          orderBy: { dayOffset: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.client.findMany({
      where: { organizationId, status: { in: ["ACTIVE", "PAUSED"] } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        nutritionPlan: {
          select: {
            caloriesTarget: true,
            proteinGrams: true,
            carbsGrams: true,
            fatGrams: true,
            waterOunces: true,
            coachOverride: true,
            weightLb: true, heightIn: true, age: true, sex: true, activityLevel: true, goal: true,
          },
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } }),
  ]);
  const effectiveTargets = await getCoachAthleteNutritionTargets({ organizationId, timezone: organization.timezone, clients });
  const grams = (value: number | null | undefined) => value == null ? "—" : `${value}g`;
  return (
    <>
      <PageHeader
        eyebrow="PROGRAMMING"
        title="Nutrition templates"
        description="Build reusable nutrition schedules and targets for client programs."
      />
      <ProgramForm kind="Nutrition" />
      <ProgramRoutineManager
        type="NUTRITION"
        programs={programs.map((program) => ({
          ...program,
          durationWeeks: program.durationWeeks || 1,
          nutritionDefaults: nutritionDefaults(program.nutritionDefaults),
        }))}
      />
      <section className="mt-10">
        <h2 className="text-2xl font-black">Athlete targets</h2>
        <p className="mt-1 text-sm text-field-muted">Today’s effective targets with template inheritance and personal adjustments.</p>
        <div className="mt-3 overflow-x-auto border-y border-field-line">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase text-field-muted">
              <tr>
                <th className="py-3">Athlete</th>
                <th>Calories</th>
                <th>Protein</th>
                <th>Carbs</th>
                <th>Fat</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => {
                const targets = effectiveTargets.get(client.id);
                return (
                <tr key={client.id} className="border-t border-field-line">
                  <td className="py-3 font-black">
                    {client.firstName} {client.lastName}
                  </td>
                  <td>{targets?.caloriesTarget ?? "—"}</td>
                  <td>{grams(targets?.proteinGrams)}</td>
                  <td>{grams(targets?.carbsGrams)}</td>
                  <td>{grams(targets?.fatGrams)}</td>
                  <td className="text-right">
                    <Link
                      href={`/clients/${client.id}#nutrition`}
                      className="rounded-lg border border-field-stone bg-white px-3 py-2 text-sm font-black"
                    >
                      Edit targets
                    </Link>
                  </td>
                </tr>
              );})}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
