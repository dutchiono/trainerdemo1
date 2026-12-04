import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchWorkbookSnapshot, googleSheetsConnection } from "@/lib/sheets/google-sheets";
import { trainerWorkbook } from "@/lib/sheets/trainer-workbook";

const staffRoles = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staffRoles.has(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => ({})) as { sourceId?: string };
  const selectedSource = body.sourceId ? await prisma.externalDataSource.findFirst({ where: { id: body.sourceId, organizationId: session.user.organizationId } }) : null;
  if (body.sourceId && !selectedSource) return NextResponse.json({ error: "Workbook not found" }, { status: 404 });
  const source = selectedSource || await prisma.externalDataSource.upsert({
    where: { organizationId_provider_externalId: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS", externalId: trainerWorkbook.id } },
    update: { title: trainerWorkbook.title, url: trainerWorkbook.url, manifestVersion: trainerWorkbook.manifestVersion, sourceRole: "HUMAN_MIRROR" },
    create: { organizationId: session.user.organizationId, externalId: trainerWorkbook.id, title: trainerWorkbook.title, url: trainerWorkbook.url, manifestVersion: trainerWorkbook.manifestVersion, sourceRole: "HUMAN_MIRROR" },
  });
  const connection = googleSheetsConnection();
  if (!connection.configured) {
    const error = connection.error || "Google Sheets credentials are not configured on the server";
    await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "NOT_CONFIGURED", lastCheckedAt: new Date(), lastError: error } });
    return NextResponse.json({ error, setup: "Add the service account credential on the server, then share the sheet with its email as Viewer." }, { status: 503 });
  }

  await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "CHECKING", lastError: null } });
  try {
    const workbook = source.externalId === trainerWorkbook.id
      ? trainerWorkbook
      : { id: source.externalId, title: source.title, url: source.url, manifestVersion: source.manifestVersion };
    const result = await fetchWorkbookSnapshot(workbook);
    const existingBatch = await prisma.importBatch.findUnique({ where: { sourceId_fingerprint: { sourceId: source.id, fingerprint: result.fingerprint } } });
    const isApplied = source.lastAppliedFingerprint === result.fingerprint;
    const hasStructuralErrors = result.issues.some((issue) => issue.severity === "ERROR");
    const status = isApplied ? "IN_SYNC" : hasStructuralErrors ? "NEEDS_REVIEW" : "CHANGES_DETECTED";
    const snapshot = JSON.parse(JSON.stringify(result.snapshot));
    const summary = { sheetCount: result.snapshot.sheets.length, expectedSheetCount: source.externalId === trainerWorkbook.id ? trainerWorkbook.sheets.length : null, issueCount: result.issues.length };

    const batch = existingBatch || await prisma.importBatch.create({
      data: {
        organizationId: session.user.organizationId,
        sourceId: source.id,
        createdById: session.user.id,
        status: isApplied ? "APPLIED" : "NEEDS_REVIEW",
        fingerprint: result.fingerprint,
        summary,
        snapshot,
        issues: { create: result.issues.map((issue) => ({ severity: issue.severity, code: issue.code, sheetId: issue.sheetId, sheetName: issue.sheetName, message: issue.message })) },
      },
    });
    await prisma.externalDataSource.update({
      where: { id: source.id },
      data: { title: result.snapshot.title, status, lastCheckedAt: new Date(), lastObservedFingerprint: result.fingerprint, lastError: null },
    });
    await prisma.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "spreadsheet.checked", entityType: "ImportBatch", entityId: batch.id, metadata: { status, issueCount: result.issues.length } } });
    return NextResponse.json({ status, batchId: batch.id, issueCount: result.issues.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spreadsheet check failed";
    await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "ERROR", lastCheckedAt: new Date(), lastError: message } });
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
