import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clientAccessOrigin } from "@/lib/client-access";
import { validConsentOrigin } from "@/lib/consent-origin";
import { availableTestAthletes, isMarkedTestAthlete, mayManageTestAthletes, testAssignmentScope } from "@/lib/test-athlete-access";

const schema = z.object({ status: z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]) });

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid status" }, { status: 400 });
  const actor = session.user;
  const { assignmentId } = await params;
  const assignment = await prisma.programAssignment.findFirst({ where: { id: assignmentId, program: { organizationId: session.user.organizationId } }, select: { id: true, clientId: true } });
  if (!assignment) return NextResponse.json({ error: "Client program not found" }, { status: 404 });
  const endsOn = parsed.data.status === "ACTIVE" ? null : new Date();
  if (await isMarkedTestAthlete(assignment.clientId)) {
    const origin = clientAccessOrigin();
    if (!origin || !validConsentOrigin(request.headers.get("origin"),request.headers.get("sec-fetch-site"),[origin]))
      return NextResponse.json({error:"This test plan is not available."},{status:403});
    try {
      return await prisma.$transaction(async tx=>{
        if (!await mayManageTestAthletes(actor,tx) ||
            !(await availableTestAthletes(tx,actor.organizationId,assignment.clientId)).length)
          return NextResponse.json({error:"This test plan is not available."},{status:403});
        const changed=await tx.programAssignment.updateMany({
          where:{id:assignment.id,clientId:assignment.clientId,...testAssignmentScope(actor.organizationId)},
          data:{status:parsed.data.status,endsOn},
        });
        if (changed.count!==1)return NextResponse.json({error:"This test plan changed."},{status:409});
        await tx.programAssignmentEvent.create({data:{programAssignmentId:assignment.id,actorId:actor.id,
          type:`STATUS_${parsed.data.status}`,metadata:{status:parsed.data.status,endsOn:endsOn?.toISOString()||null}}});
        return NextResponse.json({ok:true});
      },{isolationLevel:"Serializable"});
    } catch(error) {
      if(error&&typeof error==="object"&&"code" in error&&error.code==="P2034")
        return NextResponse.json({error:"This test plan changed."},{status:409});
      throw error;
    }
  }
  await prisma.$transaction([
    prisma.programAssignment.update({ where: { id: assignment.id }, data: { status: parsed.data.status, endsOn } }),
    prisma.programAssignmentEvent.create({ data: { programAssignmentId: assignment.id, actorId: session.user.id, type: `STATUS_${parsed.data.status}`, metadata: { status: parsed.data.status, endsOn: endsOn?.toISOString() || null } } }),
  ]);
  return NextResponse.json({ ok: true });
}
