import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({ title: z.string().trim().min(3).max(160), details: z.string().trim().min(3).max(10000), contextType: z.string().trim().max(80).optional(), contextId: z.string().trim().max(160).optional(), openGitHubIssue: z.boolean().default(false) });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the note" }, { status: 400 });
  const note = await prisma.builderNote.create({ data: { organizationId: session.user.organizationId, createdById: session.user.id, title: parsed.data.title, details: parsed.data.details, contextType: parsed.data.contextType || null, contextId: parsed.data.contextId || null } });
  let githubIssueUrl: string | null = null;
  if (parsed.data.openGitHubIssue && process.env.GITHUB_ISSUES_TOKEN) {
    const response = await fetch("https://api.github.com/repos/dutchiono/trainerdemo1/issues", { method: "POST", headers: { Authorization: `Bearer ${process.env.GITHUB_ISSUES_TOKEN}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" }, body: JSON.stringify({ title: parsed.data.title, body: `${parsed.data.details}\n\nCRM note: ${note.id}\nContext: ${parsed.data.contextType || "general"} ${parsed.data.contextId || ""}`, labels: ["jon-feedback"] }) });
    if (response.ok) githubIssueUrl = (await response.json()).html_url;
    if (githubIssueUrl) await prisma.builderNote.update({ where: { id: note.id }, data: { githubIssueUrl } });
  }
  return NextResponse.json({ id: note.id, githubIssueUrl, issueConfigured: Boolean(process.env.GITHUB_ISSUES_TOKEN) }, { status: 201 });
}
