import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { routineScheduleNotes } from "@/lib/routine-schedule";
import { assertLegacyTemplateWritable, legacySerializationConflict } from "@/lib/legacy-template-write-guard";
import { TemplateAdditionError } from "@/lib/template-change-error";

const typeSchema = z.enum(["NUTRITION", "HABIT"]);

const createRoutineSchema = z.object({
  action: z.literal("createRoutine"),
  programId: z.string().min(1),
  type: typeSchema,
  name: z.string().trim().min(1).max(120),
  week: z.number().int().min(1).max(260),
  day: z.number().int().min(1).max(7),
  daily: z.boolean().default(false),
  everyWeek: z.boolean().default(false),
});

const addItemSchema = z.object({
  action: z.literal("addItem"),
  routineId: z.string().min(1),
  type: typeSchema,
  title: z.string().trim().min(1).max(160),
  target: z.string().trim().max(240).optional().default(""),
  instructions: z.string().trim().max(2000).optional().default(""),
});

const deleteSchema = z.object({
  action: z.enum(["deleteItem", "deleteRoutine"]),
  id: z.string().min(1),
});

const nutritionDefaultsSchema = z.object({
  action: z.literal("setNutritionDefaults"),
  programId: z.string().min(1),
  caloriesTarget: z.number().int().min(0).max(20000).nullable(),
  proteinGrams: z.number().int().min(0).max(2000).nullable(),
  carbsGrams: z.number().int().min(0).max(3000).nullable(),
  fatGrams: z.number().int().min(0).max(1000).nullable(),
  waterOunces: z.number().int().min(0).max(1000).nullable(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER","ADMIN","TRAINER"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json();
  const organizationId = session.user.organizationId;
  try {
  return await prisma.$transaction(async tx => {
  if (body.action === "setNutritionDefaults") {
    const parsed = nutritionDefaultsSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Check the nutrition targets" }, { status: 400 });
    const program = await tx.program.findFirst({ where: { id: parsed.data.programId, organizationId, kind: "NUTRITION" }, select: { id: true } });
    if (!program) return NextResponse.json({ error: "Program not found" }, { status: 404 });
    const nutritionDefaults = { caloriesTarget: parsed.data.caloriesTarget, proteinGrams: parsed.data.proteinGrams, carbsGrams: parsed.data.carbsGrams, fatGrams: parsed.data.fatGrams, waterOunces: parsed.data.waterOunces };
    await assertLegacyTemplateWritable(tx,organizationId,program.id);
    await tx.program.update({ where: { id: program.id }, data: { nutritionDefaults } });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "createRoutine") {
    const parsed = createRoutineSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Check the program day" }, { status: 400 });
    const program = await tx.program.findFirst({ where: { id: parsed.data.programId, organizationId, kind: parsed.data.type }, select: { id: true, durationWeeks: true } });
    if (!program) return NextResponse.json({ error: "Program not found" }, { status: 404 });
    if (parsed.data.week > (program.durationWeeks || 1)) return NextResponse.json({ error: "Week is outside this program" }, { status: 400 });
    const routine = await tx.routine.create({ data: { organizationId, programId: program.id, name: parsed.data.name, dayOffset: (parsed.data.week - 1) * 7 + (parsed.data.daily ? 0 : parsed.data.day - 1), notes: routineScheduleNotes(parsed.data.everyWeek, parsed.data.daily) } });
    return NextResponse.json({ id: routine.id });
  }

  if (body.action === "addItem") {
    const parsed = addItemSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Check the item details" }, { status: 400 });
    const routine = await tx.routine.findFirst({ where: { id: parsed.data.routineId, organizationId, program: { kind: parsed.data.type } }, select: { id: true, programId:true, items: { select: { sortOrder: true }, orderBy: { sortOrder: "desc" }, take: 1 } } });
    if (!routine) return NextResponse.json({ error: "Program day not found" }, { status: 404 });
    await assertLegacyTemplateWritable(tx,organizationId,routine.programId);
    const item = await tx.routineItem.create({ data: { routineId: routine.id, type: parsed.data.type, title: parsed.data.title, target: parsed.data.target || null, instructions: parsed.data.instructions || null, sortOrder: (routine.items[0]?.sortOrder || 0) + 1 } });
    return NextResponse.json({ id: item.id });
  }

  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  if (parsed.data.action === "deleteItem") {
    const item = await tx.routineItem.findFirst({ where: { id: parsed.data.id, routine: { organizationId } }, select: { id: true, routine:{select:{programId:true}} } });
    if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    await assertLegacyTemplateWritable(tx,organizationId,item.routine.programId);
    await tx.routineItem.delete({ where: { id: item.id } });
  } else {
    const routine = await tx.routine.findFirst({ where: { id: parsed.data.id, organizationId }, select: { id: true,programId:true } });
    if (!routine) return NextResponse.json({ error: "Program day not found" }, { status: 404 });
    await assertLegacyTemplateWritable(tx,organizationId,routine.programId);
    await tx.routine.delete({ where: { id: routine.id } });
  }
  return NextResponse.json({ ok: true });
  }, { isolationLevel:"Serializable" });
  } catch(error) {
    if(error instanceof TemplateAdditionError) return NextResponse.json({error:error.message},{status:error.status});
    if(legacySerializationConflict(error)) return NextResponse.json({error:"The template or a linked plan changed while saving. Review the latest template before trying again."},{status:409});
    throw error;
  }
}
