import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";

const templates = {
  exercise: {
    filename: "exercise-library-columns.csv",
    headers: ["number", "name", "focus", "role", "subcategory", "notes", "video_url", "cues", "intent", "default_rest", "default_intensity", "default_target"],
  },
  intensity: {
    filename: "intensity-reference-columns.csv",
    headers: ["name", "intent", "purpose"],
  },
} as const;

export async function GET(_request: Request, context: { params: Promise<{ kind: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { kind } = await context.params;
  const template = templates[kind as keyof typeof templates];
  if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });
  return new NextResponse(`${template.headers.join(",")}\r\n`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${template.filename}"` } });
}
