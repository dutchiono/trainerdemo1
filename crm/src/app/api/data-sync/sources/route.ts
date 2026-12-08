import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const staffRoles = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);
const schema = z.object({
  url: z.string().url(),
  title: z.string().trim().max(120).optional(),
  purpose: z.string().trim().max(240).optional(),
  sourceRole: z.enum(["SOURCE", "HUMAN_MIRROR", "REFERENCE"]).default("REFERENCE"),
  mirrorOfId: z.string().trim().min(1).optional(),
  driveFolderId: z.string().trim().max(120).optional(),
  autoCheck: z.boolean().default(false),
});

function spreadsheetId(url: string) {
  return new URL(url).pathname.match(/\/spreadsheets\/d\/([^/]+)/)?.[1] || null;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staffRoles.has(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid Google Sheets URL and source details." }, { status: 400 });
  const externalId = spreadsheetId(parsed.data.url);
  if (!externalId) return NextResponse.json({ error: "That URL is not a Google spreadsheet." }, { status: 400 });
  if (parsed.data.mirrorOfId) {
    const original = await prisma.externalDataSource.findFirst({ where: { id: parsed.data.mirrorOfId, organizationId: session.user.organizationId } });
    if (!original) return NextResponse.json({ error: "Original workbook was not found." }, { status: 400 });
  }
  const source = await prisma.externalDataSource.upsert({
    where: { organizationId_provider_externalId: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS", externalId } },
    update: { title: parsed.data.title || "Google workbook", url: parsed.data.url, purpose: parsed.data.purpose || null, sourceRole: parsed.data.sourceRole, mirrorOfId: parsed.data.mirrorOfId || null, driveFolderId: parsed.data.driveFolderId || null, autoCheck: parsed.data.autoCheck },
    create: { organizationId: session.user.organizationId, externalId, title: parsed.data.title || "Google workbook", url: parsed.data.url, purpose: parsed.data.purpose || null, sourceRole: parsed.data.sourceRole, mirrorOfId: parsed.data.mirrorOfId || null, driveFolderId: parsed.data.driveFolderId || null, autoCheck: parsed.data.autoCheck, manifestVersion: "dynamic" },
  });
  return NextResponse.json({ id: source.id });
}
