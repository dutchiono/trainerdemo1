import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assignmentDay, assignmentPillars, includesPillar } from "@/lib/effective-assignments";
import { addDays } from "@/lib/calendar-day-key";
import { clientAccessOrigin } from "@/lib/client-access";
import { validConsentOrigin } from "@/lib/consent-origin";
import { availableTestAthletes, isMarkedTestAthlete, mayManageTestAthletes, testAssignmentScope } from "@/lib/test-athlete-access";

const schema = z.object({ status: z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]) });

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER","ADMIN","TRAINER"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid status" }, { status: 400 });
  const actor = session.user;
  const { assignmentId } = await params;
  const endsOn = parsed.data.status === "ACTIVE" ? null : new Date();
  const scope = { id: assignmentId, program: { organizationId: actor.organizationId }, client: { organizationId: actor.organizationId, ...(actor.role === "TRAINER" ? { assignedTrainerId: actor.id } : {}) } };
  try {
    return await prisma.$transaction(async tx=>{
      const assignment = await tx.programAssignment.findFirst({where:scope,select:{id:true,clientId:true,status:true,startsOn:true,workoutEnabled:true,nutritionProgramId:true,habitProgramId:true,templateSnapshot:true}});
      if (!assignment) return NextResponse.json({error:"Client program not found"},{status:404});
      // Scope is checked before locking. Lock in the same order as calendar
      // moves and workout logs, and re-check the scope at write time.
      await tx.$queryRaw`SELECT "id" FROM "ProgramAssignment" WHERE "id" = ${assignment.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id" = ${assignment.clientId} FOR UPDATE`;
      const marked=await isMarkedTestAthlete(assignment.clientId,tx);
      if(marked){
        const origin=clientAccessOrigin();
        if(!origin || !validConsentOrigin(request.headers.get("origin"),request.headers.get("sec-fetch-site"),[origin]) ||
          !await mayManageTestAthletes(actor,tx) || !(await availableTestAthletes(tx,actor.organizationId,assignment.clientId)).length)
          return NextResponse.json({error:"This test plan is not available."},{status:403});
      }
      if (assignment.status===parsed.data.status) return NextResponse.json({ok:true});
      if (parsed.data.status==="ACTIVE") {
        // Reopening must respect the same date-and-pillar uniqueness as assigning
        // a new template, including archived snapshot-only legacy pillars.
        const day=assignmentDay(assignment.startsOn);
        const others=await tx.programAssignment.findMany({
          where:{clientId:assignment.clientId,id:{not:assignment.id},status:"ACTIVE",startsOn:{gte:new Date(day+"T00:00:00Z"),lt:new Date(addDays(day,1)+"T00:00:00Z")}},
          select:{workoutEnabled:true,nutritionProgramId:true,habitProgramId:true,templateSnapshot:true},
        });
        if(others.some(row=>assignmentPillars.some(pillar=>includesPillar(assignment,pillar)&&includesPillar(row,pillar))))
          return NextResponse.json({error:"Another program for one of these pillars already starts on that date. Keep the current assignment or close it before reopening this one."},{status:409});
      }
      const changed=await tx.programAssignment.updateMany({
        where:{...scope,clientId:assignment.clientId,status:assignment.status,...(marked?testAssignmentScope(actor.organizationId):{})},
        data:{status:parsed.data.status,endsOn},
      });
      if(changed.count!==1) return NextResponse.json({error:"This assignment changed. Refresh and try again."},{status:409});
      await tx.programAssignmentEvent.create({data:{programAssignmentId:assignment.id,actorId:actor.id,type:`STATUS_${parsed.data.status}`,metadata:{status:parsed.data.status,endsOn:endsOn?.toISOString()||null}}});
      return NextResponse.json({ok:true});
    },{isolationLevel:"Serializable"});
  } catch(error) {
    if(error&&typeof error==="object"&&"code" in error&&error.code==="P2034") return NextResponse.json({error:"This assignment changed. Refresh and try again."},{status:409});
    throw error;
  }
}
