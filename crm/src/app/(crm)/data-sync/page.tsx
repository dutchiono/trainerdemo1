import { getServerSession } from "next-auth";
import Link from "next/link";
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

const readinessRows = [
  { area: "Session focus lookup", source: "OVERVIEW", present: "Name, intent, purpose", missing: "Nothing", result: "Selecting a session focus fills its purpose." },
  { area: "Intensity lookup", source: "OVERVIEW", present: "Name, intent, purpose", missing: "Nothing", result: "Selecting an intensity fills its description and purpose." },
  { area: "Exercise lookup", source: "Exercise Listing", present: "Number, name, notes, video URL", missing: "Focus, role, subcategory, cues, intent, default rest, default intensity, default target", result: "Selecting an exercise fills its reusable defaults." },
  { area: "Workout prescription", source: "TRAINING PROGRAM - PH1 WK1", present: "Movement, sets, reps, target, intensity, rest, cues, intent", missing: "Exercise-name reconciliation", result: "Approved rows become versioned workout programs." },
] as const;

function when(value: Date | null | undefined) {
  return value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }).format(value) : "Never";
}

export default async function DataSyncPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const [source, exerciseCount, intensityCount] = await Promise.all([
    prisma.externalDataSource.findUnique({
      where: { organizationId_provider_externalId: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS", externalId: trainerWorkbook.id } },
      include: { importBatches: { include: { issues: true }, orderBy: { detectedAt: "desc" }, take: 5 } },
    }),
    prisma.exerciseLibraryEntry.count({ where: { organizationId: session.user.organizationId, active: true } }),
    prisma.trainingReference.count({ where: { organizationId: session.user.organizationId, type: "INTENSITY" } }),
  ]);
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

    <section className="mb-6 rounded-2xl border border-[#dce4dc] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-black tracking-widest text-[#5b8c3a]">HANDOFF CHECKLIST</p><h2 className="mt-1 text-xl font-black">Workbook readiness</h2><p className="mt-1 text-sm text-[#6b756d]">Jon supplies the coaching values. The app validates, imports, and performs the lookups.</p></div><div className="flex max-w-xl flex-wrap justify-end gap-2"><span className="rounded-full bg-[#edf6e7] px-3 py-1 text-sm font-bold">11 tabs mapped</span><span className="rounded-full bg-[#edf6e7] px-3 py-1 text-sm font-bold">{exerciseCount} exercises in SQL</span><span className="rounded-full bg-[#edf6e7] px-3 py-1 text-sm font-bold">{intensityCount} intensities in SQL</span><span className={`rounded-full px-3 py-1 text-sm font-bold ${connection.configured ? "bg-[#edf6e7]" : "bg-[#fff3df] text-[#805a19]"}`}>{connection.configured ? "Google connected" : "Google credential missing"}</span></div></div>
      <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="border-y border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase tracking-wide text-[#69736b]"><tr><th className="p-3">Lookup</th><th>Source tab</th><th>Already in Jon’s sheet</th><th>Still needed from Jon</th><th>What the app does</th></tr></thead><tbody>{readinessRows.map((row) => <tr key={row.area} className="border-b border-[#edf1ed] align-top"><td className="p-3 font-black">{row.area}</td><td className="py-3 pr-4">{row.source}</td><td className="py-3 pr-4 text-[#536057]">{row.present}</td><td className="py-3 pr-4 font-semibold">{row.missing}</td><td className="py-3 text-[#536057]">{row.result}</td></tr>)}</tbody></table></div>
      <div className="mt-5 flex flex-wrap gap-3"><Link href="/api/data-sync/templates/exercise" className="rounded-lg bg-[#172019] px-4 py-2.5 text-sm font-black text-white">Download exercise column template</Link><Link href="/api/data-sync/templates/intensity" className="rounded-lg border border-[#91a494] px-4 py-2.5 text-sm font-black">Download intensity column template</Link><Link href="/training-library" className="rounded-lg border border-[#91a494] px-4 py-2.5 text-sm font-black">Open app library</Link></div>
    </section>

    <section className="mb-6 rounded-2xl border border-[#ead8a6] bg-[#fff9e8] p-5"><h2 className="font-black">Decisions still needed from Jon</h2><ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#5f532f]"><li>Resolve prescribed workout names that do not exactly match the 409 exercise records.</li><li>Identify which movements are reusable circuits or composites instead of single exercises.</li><li>Confirm whether meal planning uses four or six meals.</li><li>Confirm the weight-change recalculation rule in the nutrition calculator.</li><li>Repair or replace the broken supplement source reference to “Nutrition Database.”</li></ul></section>

    <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="font-black">Checks</h2>{!source?.importBatches.length ? <p className="mt-2 text-sm text-[#6b756d]">No checks yet.</p> : <div className="mt-3 divide-y divide-[#e8ede8]">{source.importBatches.map((batch) => <article key={batch.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><strong>{statusCopy[batch.status === "APPLIED" ? "IN_SYNC" : batch.status === "FAILED" ? "ERROR" : "NEEDS_REVIEW"]}</strong><time className="text-sm text-[#6b756d]">{when(batch.detectedAt)}</time></div><p className="text-sm text-[#536057]">{batch.issues.length ? `${batch.issues.length} workbook issue${batch.issues.length === 1 ? "" : "s"}` : "Workbook structure matches the expected tabs."}</p>{batch.issues.map((issue) => <p key={issue.id} className="mt-1 text-sm"><strong>{issue.severity}:</strong> {issue.message}</p>)}</article>)}</div>}</section>
  </>;
}
