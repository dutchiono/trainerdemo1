import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkSpreadsheetSource } from "@/lib/sheets/check-source";
import { googleSheetsConnection } from "@/lib/sheets/google-sheets";
import { trainerWorkbook } from "@/lib/sheets/trainer-workbook";

const staffRoles = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staffRoles.has(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { sourceId?: string };
  let source = body.sourceId ? await prisma.externalDataSource.findFirst({ where: { id: body.sourceId, organizationId: session.user.organizationId } }) : null;
  if (body.sourceId && !source) return NextResponse.json({ error: "Workbook not found" }, { status: 404 });
  source ||= await prisma.externalDataSource.upsert({ where: { organizationId_provider_externalId: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS", externalId: trainerWorkbook.id } }, update: { title: trainerWorkbook.title, url: trainerWorkbook.url, manifestVersion: trainerWorkbook.manifestVersion, sourceRole: "HUMAN_MIRROR" }, create: { organizationId: session.user.organizationId, externalId: trainerWorkbook.id, title: trainerWorkbook.title, url: trainerWorkbook.url, manifestVersion: trainerWorkbook.manifestVersion, sourceRole: "HUMAN_MIRROR" } });
  const connection = googleSheetsConnection();
  if (!connection.configured) return NextResponse.json({ error: connection.error || "Google Sheets credentials are not configured on the server" }, { status: 503 });
  try { return NextResponse.json(await checkSpreadsheetSource(source.id, session.user.organizationId, session.user.id)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Spreadsheet check failed" }, { status: 502 }); }
}
