import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { googleSheetsConnection } from "@/lib/sheets/google-sheets";
import { trainerWorkbook } from "@/lib/sheets/trainer-workbook";
import { PageHeader } from "@/components/PageHeader";
import { SpreadsheetCheckButton } from "@/components/SpreadsheetCheckButton";

const statusCopy = {
  NOT_CONFIGURED: "Connection needed",
  READY: "Ready",
  CHECKING: "Checking",
  IN_SYNC: "In sync",
  CHANGES_DETECTED: "Changes waiting",
  NEEDS_REVIEW: "Review required",
  ERROR: "Check failed",
} as const;

function when(value: Date | null | undefined) {
  return value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }).format(value) : "Never";
}

export default async function DataSyncPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const source = await prisma.externalDataSource.findUnique({
    where: { organizationId_provider_externalId: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS", externalId: trainerWorkbook.id } },
    include: { importBatches: { include: { issues: true }, orderBy: { detectedAt: "desc" }, take: 5 } },
  });
  const connection = googleSheetsConnection();
  const status = source?.status || "NOT_CONFIGURED";

  return <>
    <PageHeader eyebrow="DATA" title="Spreadsheet sync" description="Trainer edits are reviewed here before they change the app." />
    <section className="mb-6 rounded-2xl border border-[#dce4dc] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-black tracking-widest text-[#5b8c3a]">GOOGLE SHEETS</p><h2 className="mt-1 text-xl font-black">{trainerWorkbook.title}</h2><a href={trainerWorkbook.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[#47742c] underline">Open source sheet</a></div>
        <span className="rounded-full bg-[#edf6e7] px-3 py-1 text-sm font-black text-[#31551f]">{statusCopy[status]}</span>
      </div>
      <dl className="my-5 grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-[#6b756d]">Last checked</dt><dd className="font-bold">{when(source?.lastCheckedAt)}</dd></div><div><dt className="text-[#6b756d]">Last applied</dt><dd className="font-bold">{when(source?.lastSyncedAt)}</dd></div><div><dt className="text-[#6b756d]">Server access</dt><dd className="font-bold">{connection.configured ? "Credential installed" : "Credential needed"}</dd></div></dl>
      {connection.serviceAccountEmail && <p className="mb-4 rounded-lg bg-[#f5f7f5] p-3 text-sm">Share the sheet with <strong>{connection.serviceAccountEmail}</strong> as Viewer.</p>}
      {(source?.lastError || connection.error) && <p className="mb-4 rounded-lg border border-[#ead8a6] bg-[#fff9e8] p-3 text-sm">{source?.lastError || connection.error}</p>}
      <SpreadsheetCheckButton />
    </section>

    <section className="mb-6 overflow-hidden rounded-2xl border border-[#dce4dc] bg-white"><div className="border-b border-[#dce4dc] p-5"><h2 className="font-black">Expected workbook</h2><p className="text-sm text-[#6b756d]">{trainerWorkbook.sheets.length} tabs · names and tab IDs are checked before data is staged.</p></div><div className="divide-y divide-[#e8ede8]">{trainerWorkbook.sheets.map((sheet) => <div key={sheet.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[1fr_180px_120px]"><strong>{sheet.title}</strong><span className="text-[#536057]">{sheet.kind}</span><code>{sheet.range}</code></div>)}</div></section>

    <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="font-black">Checks</h2>{!source?.importBatches.length ? <p className="mt-2 text-sm text-[#6b756d]">No checks yet.</p> : <div className="mt-3 divide-y divide-[#e8ede8]">{source.importBatches.map((batch) => <article key={batch.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><strong>{statusCopy[batch.status === "APPLIED" ? "IN_SYNC" : batch.status === "FAILED" ? "ERROR" : "NEEDS_REVIEW"]}</strong><time className="text-sm text-[#6b756d]">{when(batch.detectedAt)}</time></div><p className="text-sm text-[#536057]">{batch.issues.length ? `${batch.issues.length} workbook issue${batch.issues.length === 1 ? "" : "s"}` : "Workbook structure matches the expected tabs."}</p>{batch.issues.map((issue) => <p key={issue.id} className="mt-1 text-sm"><strong>{issue.severity}:</strong> {issue.message}</p>)}</article>)}</div>}</section>
  </>;
}
