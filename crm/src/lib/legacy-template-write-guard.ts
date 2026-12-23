import type { Prisma } from "@/generated/prisma/client";
import { TemplateAdditionError } from "@/lib/template-change-error";

/** Old installed clients may still call a direct editor mutation route.
 * Never let that route bypass the atomic template review + linked-plan apply.
 * Run inside the same serializable transaction as the mutation. */
export async function assertLegacyTemplateWritable(tx: Prisma.TransactionClient, organizationId:string, programId:string|null) {
  if (!programId) return;
  const linked = await tx.programAssignment.findFirst({ where: { status:"ACTIVE",client:{organizationId}, OR:[
    {programId},{nutritionProgramId:programId},{habitProgramId:programId},
    {templateSnapshot:{path:["workout","id"],equals:programId}},
    {templateSnapshot:{path:["nutrition","id"],equals:programId}},
    {templateSnapshot:{path:["habits","id"],equals:programId}},
  ]}, select:{id:true} });
  if (linked) throw new TemplateAdditionError("This template has linked athlete programs. Review and save its changes in the current template editor.",409);
}
export function legacySerializationConflict(error: unknown) {
  return !!error && typeof error === "object" && "code" in error && error.code === "P2034";
}
