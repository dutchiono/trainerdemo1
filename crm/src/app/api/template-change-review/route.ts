import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { reviewTemplate, templateReviewSchema } from "@/lib/template-review-server";
import { TemplateAdditionError } from "@/lib/template-additions-server";

export async function POST(request: Request) {
  const session=await getServerSession(authOptions);
  if(!session?.user || !["OWNER","ADMIN","TRAINER"].includes(session.user.role)) return NextResponse.json({error:"Only a coach can edit templates"},{status:403});
  const origin=request.headers.get("origin");
  const sameOrigin=origin && [process.env.NEXTAUTH_URL,process.env.APP_URL,request.url].some(value=>{
    try {return value && new URL(value).origin===origin;} catch {return false;}
  });
  if(!sameOrigin||request.headers.get("sec-fetch-site")==="cross-site"||!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({error:"Review template changes from the template editor"},{status:403});
  const secret=process.env.NEXTAUTH_SECRET;
  if(!secret) return NextResponse.json({error:"Template review is unavailable"},{status:503});
  const raw=await request.text().catch(()=>"");
  if(Buffer.byteLength(raw,"utf8")>2_000_000) return NextResponse.json({error:"This template draft is too large"},{status:413});
  let body:unknown;
  try {body=JSON.parse(raw);} catch {return NextResponse.json({error:"Check the template changes"},{status:400});}
  const requestData=templateReviewSchema.safeParse(body);
  if(!requestData.success) return NextResponse.json({error:"Check the template changes and selected start date"},{status:400});
  try {
    const actor={id:session.user.id,organizationId:session.user.organizationId,role:session.user.role};
    return NextResponse.json(await reviewTemplate(requestData.data,actor,secret),{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    if(error instanceof TemplateAdditionError) return NextResponse.json({error:error.message},{status:error.status});
    if(error&&typeof error==="object"&&"code" in error&&error.code==="P2034") return NextResponse.json({error:"The template or a linked plan changed. Nothing was saved. Review again."},{status:409});
    console.error("Template review failed");
    return NextResponse.json({error:"Template review failed. Nothing was saved."},{status:500});
  }
}
