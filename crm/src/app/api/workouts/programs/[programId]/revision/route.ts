import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveWorkoutTemplate, workoutMutationSchema } from "@/lib/template-mutations";
import { assertLegacyTemplateWritable, legacySerializationConflict } from "@/lib/legacy-template-write-guard";
import { TemplateAdditionError } from "@/lib/template-additions-server";

export async function POST(request: Request, context: { params: Promise<{ programId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER","ADMIN","TRAINER"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = workoutMutationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the workout program" }, { status: 400 });
  const { programId } = await context.params;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const program = await tx.program.findFirst({ where: { id: programId, organizationId: session.user.organizationId, kind:"WORKOUT" }, include: { workoutRevisions: { where: {active:true} } } });
      if (!program) throw new TemplateAdditionError("Program not found",404);
      await assertLegacyTemplateWritable(tx,session.user.organizationId,program.id);
      return saveWorkoutTemplate(tx, session.user.organizationId, session.user.id, program, parsed.data);
    }, {isolationLevel:"Serializable"});
    return NextResponse.json({ id: result.revisionId, revisionKey: result.revisionKey });
  } catch (error) {
    if (error instanceof TemplateAdditionError) return NextResponse.json({error:error.message},{status:error.status});
    if(legacySerializationConflict(error)) return NextResponse.json({error:"The template or a linked plan changed while saving. Review the latest template before trying again."},{status:409});
    throw error;
  }
}
