import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMarkedTestAthlete } from "@/lib/test-athlete-access";
import { testAthleteCookie } from "@/lib/test-athlete-cookie";
import { previewClientCookie, viewModeCookie } from "@/lib/view-mode";

function publicUrl(request: Request, pathname: string) {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const requestUrl = new URL(request.url);
  const origin = forwardedHost ? `${forwardedProtocol || requestUrl.protocol.replace(":", "")}://${forwardedHost}` : requestUrl.origin;
  return new URL(pathname, origin);
}

export async function GET(request: Request, context: { params: Promise<{ mode: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.redirect(publicUrl(request, "/login"));
  const { mode } = await context.params;
  const response = NextResponse.redirect(publicUrl(request, "/dashboard"));
  if (mode !== "client" || session.user.role === "CLIENT") {
    response.cookies.delete(viewModeCookie);
    response.cookies.delete(previewClientCookie);
    response.cookies.delete(testAthleteCookie);
    return response;
  }
  const requestedId = new URL(request.url).searchParams.get("clientId");
  const organizationId = session.user.organizationId;
  const client = requestedId
    ? await prisma.client.findFirst({ where: { id: requestedId, organizationId }, select: { id: true } })
    : await prisma.client.findFirst({ where: { organizationId, status: "ACTIVE" }, select: { id: true }, orderBy: [{ email: "asc" }, { createdAt: "asc" }] });
  if (!client || await isMarkedTestAthlete(client.id)) return NextResponse.redirect(publicUrl(request, "/clients"));
  response.cookies.set(viewModeCookie, "client", { httpOnly: true, sameSite: "lax", path: "/" });
  response.cookies.set(previewClientCookie, client.id, { httpOnly: true, sameSite: "lax", path: "/" });
  return response;
}
