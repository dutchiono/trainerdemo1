import { prisma } from "@/lib/prisma";
import { fetchWorkbookSnapshot } from "./google-sheets";
import { trainerWorkbook } from "./trainer-workbook";

export async function checkSpreadsheetSource(sourceId: string, organizationId: string, createdById?: string) {
  const source = await prisma.externalDataSource.findFirst({ where: { id: sourceId, organizationId } });
  if (!source) throw new Error("Workbook not found");
  await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "CHECKING", lastError: null } });
  try {
    const workbook = source.externalId === trainerWorkbook.id ? trainerWorkbook : { id: source.externalId, title: source.title, url: source.url, manifestVersion: source.manifestVersion };
    const result = await fetchWorkbookSnapshot(workbook);
    const existingBatch = await prisma.importBatch.findUnique({ where: { sourceId_fingerprint: { sourceId: source.id, fingerprint: result.fingerprint } } });
    const isApplied = source.lastAppliedFingerprint === result.fingerprint;
    const hasStructuralErrors = result.issues.some((issue) => issue.severity === "ERROR");
    const status = isApplied ? "IN_SYNC" : hasStructuralErrors ? "NEEDS_REVIEW" : "CHANGES_DETECTED";
    const summary = { sheetCount: result.snapshot.sheets.length, expectedSheetCount: source.externalId === trainerWorkbook.id ? trainerWorkbook.sheets.length : null, issueCount: result.issues.length };
    const batch = existingBatch || await prisma.importBatch.create({ data: { organizationId, sourceId: source.id, createdById, status: isApplied ? "APPLIED" : "NEEDS_REVIEW", fingerprint: result.fingerprint, summary, snapshot: JSON.parse(JSON.stringify(result.snapshot)), issues: { create: result.issues.map((issue) => ({ severity: issue.severity, code: issue.code, sheetId: issue.sheetId, sheetName: issue.sheetName, message: issue.message })) } } });
    await prisma.externalDataSource.update({ where: { id: source.id }, data: { title: result.snapshot.title, status, lastCheckedAt: new Date(), lastObservedFingerprint: result.fingerprint, lastError: null } });
    await prisma.auditEvent.create({ data: { organizationId, actorId: createdById, action: "spreadsheet.checked", entityType: "ImportBatch", entityId: batch.id, metadata: { status, issueCount: result.issues.length, automatic: !createdById } } });
    return { status, batchId: batch.id, issueCount: result.issues.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spreadsheet check failed";
    await prisma.externalDataSource.update({ where: { id: source.id }, data: { status: "ERROR", lastCheckedAt: new Date(), lastError: message } });
    throw new Error(message);
  }
}
