import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { syncTemplateAdditions, TemplateAdditionError } from "@/lib/template-additions-server";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), fromDate: z.iso.date().optional() }),
  z.object({ action: z.literal("apply"), fromDate: z.iso.date(), previewToken: z.string().regex(/^\d{13}\.[0-9a-f]{64}$/) }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN", "TRAINER"].includes(session.user.role)) {
    return NextResponse.json({ error: "Only a coach can apply template additions" }, { status: 403 });
  }
  const origin = request.headers.get("origin");
  const candidates = [process.env.NEXTAUTH_URL, process.env.APP_URL, request.url];
  const sameOrigin = origin && candidates.some((value) => {
    try { return value && new URL(value).origin === origin; } catch { return false; }
  });
  if (!sameOrigin || request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Use the client’s program editor to apply additions" }, { status: 403 });
  }
  const data = schema.safeParse(await request.json().catch(() => null));
  if (!data.success) return NextResponse.json({ error: "Check the date and preview again" }, { status: 400 });
  const originSecret = process.env.NEXTAUTH_SECRET;
  if (!originSecret) return NextResponse.json({ error: "Template additions are unavailable" }, { status: 503 });
  const { assignmentId } = await params;
  try {
    const result = await syncTemplateAdditions({
      assignmentId, actorId: session.user.id, organizationId: session.user.organizationId,
      fromDate: data.data.fromDate, previewToken: data.data.action === "apply" ? data.data.previewToken : undefined, originSecret,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof TemplateAdditionError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "The program changed while applying. Preview again." }, { status: 409 });
    }
    console.error("Template additions could not be processed");
    return NextResponse.json({ error: "Template additions could not be processed" }, { status: 500 });
  }
}
