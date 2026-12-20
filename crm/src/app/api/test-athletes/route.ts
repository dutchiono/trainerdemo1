import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clientAccessOrigin } from "@/lib/client-access";
import { validConsentOrigin } from "@/lib/consent-origin";
import { availableTestAthletes, mayManageTestAthletes, publicTestAthlete, testAssignmentScope, testAthleteArchived, testAthleteCreated, testAthleteOpened } from "@/lib/test-athlete-access";
import { readTestAthlete, sealTestAthlete, testAthleteCookie, testAthleteLifetime } from "@/lib/test-athlete-cookie";
import { previewClientCookie, viewModeCookie } from "@/lib/view-mode";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const schema = z.discriminatedUnion("action", [
  z.object({action:z.literal("create"), name:z.string().trim().min(1).max(64)}).strict(),
  z.object({action:z.literal("open"), id}).strict(),
  z.object({action:z.literal("archive"), id}).strict(),
  z.object({action:z.literal("close")}).strict(),
]);
const json = (body: object, status = 200) => NextResponse.json(body, {status, headers:{"Cache-Control":"no-store"}});
const forbidden = () => json({error:"Test accounts aren’t available to this account."},403);
const absent = () => json({error:"This is not an available test account."},404);
async function staff() {
  const user=(await getServerSession(authOptions))?.user;
  return user && await mayManageTestAthletes(user) ? user : null;
}
function clearPreview(response: NextResponse) {
  for(const key of [viewModeCookie,previewClientCookie,testAthleteCookie]) response.cookies.delete(key);
  return response;
}
export async function GET() {
  const actor = await staff();
  if (!actor) return forbidden();
  const athletes=await availableTestAthletes(prisma,actor.organizationId);
  return json({athletes:athletes.map(publicTestAthlete)});
}
export async function POST(request: Request) {
  const actor = await staff();
  if (!actor) return forbidden();
  const origin=clientAccessOrigin();
  if (!origin || !validConsentOrigin(request.headers.get("origin"),request.headers.get("sec-fetch-site"),[origin]) ||
      request.headers.get("content-type")?.split(";")[0]?.trim()!=="application/json") return forbidden();
  const data=schema.safeParse(await request.json().catch(() => null));
  if (!data.success) return json({error:"Check the test account details."},400);
  const m=data.data;
  if (m.action==="close") return clearPreview(json({href:"/test-accounts"}));
  const secret=process.env.NEXTAUTH_SECRET;
  if (!secret) return json({error:"Test preview is unavailable."},503);
  if (await readTestAthlete((await cookies()).get(testAthleteCookie)?.value,actor,secret))
    return json({error:"Exit the read-only test preview first."},403);

  try {
    const outcome=await prisma.$transaction(async tx=>{
      if (!await mayManageTestAthletes(actor,tx)) return {kind:"forbidden" as const};
      if(m.action==="create"){
        if ((await availableTestAthletes(tx,actor.organizationId)).length>=12) return {kind:"limit" as const};
        const row=await tx.client.create({data:{organizationId:actor.organizationId,
          firstName:m.name,lastName:"(Test)",status:"INACTIVE"},
          select:{id:true,firstName:true,createdAt:true}});
        await tx.auditEvent.create({data:{organizationId:actor.organizationId,actorId:actor.id,
          action:testAthleteCreated,entityType:"Client",entityId:row.id,metadata:{version:1,synthetic:true}}});
        return {kind:"created" as const,athlete:publicTestAthlete(row)};
      }
      const [row]=await availableTestAthletes(tx,actor.organizationId,m.id);
      if(!row)return {kind:"absent" as const};
      const cancelled=m.action==="archive"?await tx.programAssignment.updateMany({
        where:{clientId:row.id,status:"ACTIVE",...testAssignmentScope(actor.organizationId)},
        data:{status:"CANCELLED"},
      }):null;
      await tx.auditEvent.create({data:{organizationId:actor.organizationId,actorId:actor.id,
        action:m.action==="archive"?testAthleteArchived:testAthleteOpened,entityType:"Client",entityId:row.id,
        metadata:{version:1,synthetic:true,...(cancelled?{cancelledTestPlans:cancelled.count}:{})}}});
      return {kind:m.action,id:row.id};
    },{isolationLevel:"Serializable"});
    if(outcome.kind==="forbidden")return forbidden();
    if(outcome.kind==="limit")return json({error:"Archive an unused test account before creating another."},409);
    if(outcome.kind==="absent")return absent();
    if(outcome.kind==="created")return json({athlete:outcome.athlete},201);
    if(outcome.kind==="archive")return json({ok:true});
    const response=clearPreview(json({href:"/dashboard"}));
    response.cookies.set(testAthleteCookie,await sealTestAthlete(actor,outcome.id,secret),
      {httpOnly:true,sameSite:"strict",secure:origin.startsWith("https:"),path:"/",maxAge:testAthleteLifetime});
    return response;
  } catch (error) {
    if(error && typeof error==="object" && "code" in error && error.code==="P2034")
      return json({error:"The test account changed. Refresh and try again."},409);
    console.error("Test account operation failed");
    return json({error:"Could not finish the test account operation."},500);
  }
}
