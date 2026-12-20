import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { clientPortalAllowed } from "@/lib/client-portal-policy";
import { readTestAthlete, testAthleteCookie } from "@/lib/test-athlete-cookie";

const testPages = new Set(["/dashboard","/coaching","/workouts","/check-ins","/roadmap","/onboarding","/profile",
  "/test-accounts","/legal/terms","/legal/privacy"]);
const testReads = new Set(["/api/check-ins","/api/onboarding"]);
function testRequestAllowed(request: NextRequest, id: string) {
  const path=request.nextUrl.pathname;
  const read=request.method==="GET"||request.method==="HEAD";
  if (path==="/api/test-athletes") return read||request.method==="POST";
  if ((path==="/api/auth/session"||path==="/api/auth/csrf")&&read) return true;
  if (path==="/api/auth/signout" && request.method==="POST") return true;
  if (path==="/api/view-mode/trainer" && read) return true;
  if (!read) return false;
  if (testReads.has(path)) {
    const ids=request.nextUrl.searchParams.getAll("clientId");
    return ids.length===1&&ids[0]===id;
  }
  return testPages.has(path) || /^\/workouts\/[^/]+$/.test(path)&&path!=="/workouts/programs";
}

export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request });
  const rawTest=request.cookies.get(testAthleteCookie)?.value;
  if(rawTest&&token&&(token.role==="OWNER"||token.role==="ADMIN")&&typeof token.userId==="string"&&typeof token.organizationId==="string"){
    const id=await readTestAthlete(rawTest,{id:token.userId,organizationId:token.organizationId},process.env.NEXTAUTH_SECRET);
    if(id&&!testRequestAllowed(request,id)){
      if(request.nextUrl.pathname.startsWith("/api/")||request.method!=="GET"&&request.method!=="HEAD")
        return NextResponse.json({error:"Test athlete preview is read-only."},{status:403});
      return NextResponse.redirect(new URL("/dashboard",request.url));
    }
  }
  if (token?.role !== "CLIENT" || clientPortalAllowed(request.nextUrl.pathname, request.method)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.redirect(new URL("/dashboard", request.url));
}

export const config = { matcher: ["/((?!_next/|favicon.ico|icon.svg|manifest.webmanifest|sw.js|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2)$).*)"] };
