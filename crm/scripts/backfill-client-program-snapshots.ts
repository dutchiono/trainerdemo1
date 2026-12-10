import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

async function main() {
  const allAssignments = await prisma.programAssignment.findMany({ include: { program: { include: { routines: { include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { dayOffset: "asc" } }, workoutRevisions: { where: { active: true }, include: { templates: { include: { exercises: { orderBy: { sortOrder: "asc" } } }, orderBy: { sortOrder: "asc" } } } } } } } });
  const assignments = allAssignments.filter((assignment) => !assignment.templateSnapshot);
  for (const assignment of assignments) {
    const hasNutrition = Boolean(assignment.program.nutritionDefaults) || assignment.program.routines.some((routine) => routine.items.some((item) => item.type === "NUTRITION"));
    const hasHabits = assignment.program.routines.some((routine) => routine.items.some((item) => item.type === "HABIT"));
    const snapshot = JSON.parse(JSON.stringify({ version: 1, workout: assignment.workoutEnabled ? assignment.program : null, nutrition: hasNutrition ? assignment.program : null, habits: hasHabits ? assignment.program : null }));
    await prisma.programAssignment.update({ where: { id: assignment.id }, data: { nutritionProgramId: hasNutrition ? assignment.programId : null, habitProgramId: hasHabits ? assignment.programId : null, templateSnapshot: snapshot } });
  }
  console.log(`Backfilled ${assignments.length} client program snapshots.`);
}

main().finally(() => prisma.$disconnect());
