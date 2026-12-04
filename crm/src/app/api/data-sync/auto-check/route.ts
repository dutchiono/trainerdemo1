import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkSpreadsheetSource } from "@/lib/sheets/check-source";

export async function POST(request: Request) {
  const secret = process.env.SYNC_CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const sources = await prisma.externalDataSource.findMany({ where: { provider: "GOOGLE_SHEETS", autoCheck: true } });
  const results = [];
  for (const source of sources) {
    try { results.push({ sourceId: source.id, ...(await checkSpreadsheetSource(source.id, source.organizationId)) }); }
    catch (error) { results.push({ sourceId: source.id, error: error instanceof Error ? error.message : "Check failed" }); }
  }
  return NextResponse.json({ checked: results.length, results });
}
