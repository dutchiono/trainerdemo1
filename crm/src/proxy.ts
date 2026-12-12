import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { clientPortalAllowed } from "@/lib/client-portal-policy";

export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request });
  if (token?.role !== "CLIENT" || clientPortalAllowed(request.nextUrl.pathname, request.method)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.redirect(new URL("/dashboard", request.url));
}

export const config = { matcher: ["/((?!_next/|favicon.ico|icon.svg|manifest.webmanifest|sw.js|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2)$).*)"] };
