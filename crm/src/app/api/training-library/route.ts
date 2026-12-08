import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { googleSheetsConnection } from "@/lib/sheets/google-sheets";
import { pushAppToCopy } from "@/lib/sheets/sync-workbook";

const reference = z.object({ type: z.enum(["SESSION_FOCUS", "INTENSITY"]), name: z.string().trim().min(1).max(80), intent: z.string().trim().min(1).max(1000), purpose: z.string().trim().max(500) });
const exercise = z.object({ name: z.string().trim().min(1).max(160), focus: z.string().trim().min(1).max(80), role: z.string().trim().min(1).max(80), subcategory: z.string().trim().max(120), equipment: z.string().trim().max(120), notes: z.string().trim().max(2000).optional(), cues: z.string().trim().max(3000).optional(), intent: z.string().trim().max(3000).optional(), defaultRest: z.string().trim().max(120).optional(), defaultIntensity: z.string().trim().max(80).optional(), defaultTarget: z.string().trim().max(160).optional(), videoUrl: z.string().trim().max(500).optional() });
const schema = z.object({ references: z.array(reference).max(50), exercises: z.array(exercise).max(1500), pushToCopy: z.boolean().optional() });

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN", "TRAINER"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the training library" }, { status: 400 });
  const organizationId = session.user.organizationId;
  const duplicateReference = parsed.data.references.find((entry, index, rows) => rows.findIndex((row) => row.type === entry.type && row.name.toLowerCase() === entry.name.toLowerCase()) !== index);
  const duplicateExercise = parsed.data.exercises.find((entry, index, rows) => rows.findIndex((row) => row.name.toLowerCase() === entry.name.toLowerCase() && row.focus.toLowerCase() === entry.focus.toLowerCase() && row.role.toLowerCase() === entry.role.toLowerCase()) !== index);
  if (duplicateReference || duplicateExercise) return NextResponse.json({ error: `Duplicate ${duplicateReference ? "reference" : "exercise"} row` }, { status: 400 });
  await prisma.$transaction(async (tx) => {
    await tx.trainingReference.deleteMany({ where: { organizationId } });
    await tx.exerciseLibraryEntry.deleteMany({ where: { organizationId } });
    if (parsed.data.references.length) await tx.trainingReference.createMany({ data: parsed.data.references.map((entry, sortOrder) => ({ organizationId, ...entry, purpose: entry.purpose || null, sortOrder })) });
    if (parsed.data.exercises.length) await tx.exerciseLibraryEntry.createMany({ data: parsed.data.exercises.map((entry, sortOrder) => ({ organizationId, ...entry, subcategory: entry.subcategory || null, equipment: entry.equipment || null, notes: entry.notes || null, cues: entry.cues || null, intent: entry.intent || null, defaultRest: entry.defaultRest || null, defaultIntensity: entry.defaultIntensity || null, defaultTarget: entry.defaultTarget || null, videoUrl: entry.videoUrl || null, sortOrder })) });
  });
  await prisma.auditEvent.create({ data: { organizationId, actorId: session.user.id, action: "training_library.updated", entityType: "Organization", entityId: organizationId, metadata: { references: parsed.data.references.length, exercises: parsed.data.exercises.length } } });

  let sheetSync: { synced: boolean; rowsWritten?: number; warning?: string } = { synced: false };
  if (parsed.data.pushToCopy !== false && googleSheetsConnection().configured) {
    try {
      const pushed = await pushAppToCopy(organizationId, session.user.id);
      sheetSync = { synced: true, rowsWritten: pushed.rowsWritten };
    } catch (error) {
      sheetSync = { synced: false, warning: error instanceof Error ? error.message : "Could not push to Copy sheet" };
    }
  }

  return NextResponse.json({ ok: true, sheetSync });
}
