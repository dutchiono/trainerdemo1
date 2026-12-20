import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { SpreadsheetCheckButton } from "@/components/SpreadsheetCheckButton";
import { SpreadsheetArchiveButton } from "@/components/SpreadsheetArchiveButton";
import { SpreadsheetSourceManager } from "@/components/SpreadsheetSourceManager";
import { SpreadsheetSyncControls } from "@/components/SpreadsheetSyncControls";
import { WorkoutBuilderImportButton } from "@/components/WorkoutBuilderImportButton";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { googleSheetsConnection } from "@/lib/sheets/google-sheets";
import { trainerWorkbook, trainerWorkbookSource } from "@/lib/sheets/trainer-workbook";

const statusCopy = { NOT_CONFIGURED: "Connection needed", READY: "Ready", CHECKING: "Checking", IN_SYNC: "In sync", CHANGES_DETECTED: "Changes waiting", NEEDS_REVIEW: "Review required", ERROR: "Check failed" } as const;
const roleCopy: Record<string, string> = { SOURCE: "Jon’s Main Template (Read-Only)", HUMAN_MIRROR: "Our Working Copy (App Syncs Here)", REFERENCE: "Reference workbook" };
const readinessRows = [
  { area: "Workout-builder exercises", source: "Exercise Library", present: "Exercise, role, focus, subcategory, equipment, notes/cues", missing: "Nothing required", result: "Updates shared exercise records by name + focus + role." },
  { area: "Workout-builder program", source: "Session 1–4", present: "Focus, exercise, sets, reps, load, RPE, rest, notes", missing: "Intensity and multi-week progression remain app-managed", result: "Publishes a versioned app program. Past logs stay unchanged." },
  { area: "Session focus", source: "OVERVIEW", present: "Name, intent, purpose", missing: "Nothing", result: "Selection fills its purpose." },
  { area: "Intensity", source: "OVERVIEW", present: "Name, intent, purpose", missing: "Nothing", result: "Selection fills its description." },
  { area: "Exercise", source: "Exercise Listing", present: "Number, name, notes, video URL", missing: "Focus, role, subcategory, cues, intent, default rest, default intensity, default target", result: "Selection fills reusable defaults." },
  { area: "Workout", source: "TRAINING PROGRAM - PH1 WK1", present: "Movement, sets, reps, target, intensity, rest, cues, intent", missing: "Exercise-name reconciliation", result: "Approved rows become versioned programs." },
] as const;

type SnapshotTab = { sheetId: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } };
function when(value: Date | null | undefined) { return value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }).format(value) : "Never"; }
function snapshotTabs(snapshot: unknown): SnapshotTab[] {
  if (!snapshot || typeof snapshot !== "object" || !("sheets" in snapshot) || !Array.isArray(snapshot.sheets)) return [];
  return snapshot.sheets.filter((sheet): sheet is SnapshotTab => Boolean(sheet && typeof sheet === "object" && "sheetId" in sheet && "title" in sheet));
}

export default async function DataSyncPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const [sources, exerciseCount, intensityCount] = await Promise.all([
    prisma.externalDataSource.findMany({ where: { organizationId: session.user.organizationId, provider: "GOOGLE_SHEETS" }, include: { mirrorOf: true, archives: { orderBy: { createdAt: "desc" }, take: 20 }, importBatches: { include: { issues: true }, orderBy: { detectedAt: "desc" }, take: 5 } }, orderBy: [{ sourceRole: "asc" }, { createdAt: "asc" }] }),
    prisma.exerciseLibraryEntry.count({ where: { organizationId: session.user.organizationId, active: true } }),
    prisma.trainingReference.count({ where: { organizationId: session.user.organizationId, type: "INTENSITY" } }),
  ]);
  const connection = googleSheetsConnection();

  return <>
    <PageHeader eyebrow="DATA" title="Spreadsheet sync" description="Register Jon’s workbooks, detect changes, and publish supported sheet data into the app without rewriting his originals." />

    <SpreadsheetSyncControls hasMain={sources.some((s) => s.externalId === trainerWorkbookSource.id)} />

    <section className="mb-6 rounded-2xl border border-field-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">Workbook registry</h2><p className="text-sm text-field-muted">One source per job: original, safety copy, nutrition library, program library, or another future workbook.</p></div><span className={`rounded-full px-3 py-1 text-sm font-bold ${connection.configured ? "bg-field-surface-muted" : "bg-[#F3ECE0]"}`}>{connection.configured ? "Google credential installed" : "Google credential missing"}</span></div>
      {connection.serviceAccountEmail && <p className="mb-4 rounded-lg bg-field-mist p-3 text-sm">Share Jon’s source with <strong>{connection.serviceAccountEmail}</strong> as Viewer. Share the server mirror and archive folder as Editor.</p>}
      <SpreadsheetSourceManager sources={sources.map(({ id, title, sourceRole }) => ({ id, title, sourceRole }))} />
      <p className="mt-3 text-sm text-field-support-ink">Known Drive folder: <a className="font-bold underline" href={`https://drive.google.com/drive/folders/${trainerWorkbookSource.folderId}`} target="_blank" rel="noreferrer">open folder</a></p>
    </section>

    <div className="space-y-6">
      {sources.map((source) => {
        const latest = source.importBatches[0];
        const tabs = snapshotTabs(latest?.snapshot);
        const tabNames = new Set(tabs.map((tab) => tab.title.toLowerCase()));
        const isWorkoutBuilder = tabNames.has("exercise library") && tabNames.has("session 1");
        return <section key={source.id} className="overflow-hidden rounded-2xl border border-field-line bg-white">
          <div className="p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-black tracking-widest text-field-forest">{roleCopy[source.sourceRole] || source.sourceRole}</p><h2 className="mt-1 text-xl font-black">{source.title}</h2><p className="text-sm text-field-support-ink">{source.purpose || "Purpose not assigned"}{source.mirrorOf ? ` · mirrors ${source.mirrorOf.title}` : ""}</p><a href={source.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-field-forest underline">Open workbook</a></div><span className="rounded-full bg-field-surface-muted px-3 py-1 text-sm font-black text-field-forest">{statusCopy[source.status]}</span></div>
            <dl className="my-4 grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-field-muted">Last read</dt><dd className="font-bold">{when(source.lastCheckedAt)}</dd></div><div><dt className="text-field-muted">Live tabs found</dt><dd className="font-bold">{tabs.length || "Not read yet"}</dd></div><div><dt className="text-field-muted">Automatic checks</dt><dd className="font-bold">{source.autoCheck ? "Enabled" : "Off"}</dd></div></dl>
            {source.lastError && <div className="mb-4 rounded-xl border border-[#DFD1B7] bg-[#F6F1E7] p-4 text-sm"><strong className="block text-base">Connection needs one more step</strong><p className="mt-1">{source.lastError}</p>{connection.serviceAccountEmail && source.lastError.toLowerCase().includes("share") && <ol className="mt-3 list-decimal space-y-1 pl-5"><li>Open this workbook using the link above.</li><li>Press <strong>Share</strong>.</li><li>Add <code className="select-all rounded bg-white px-1.5 py-0.5 font-bold">{connection.serviceAccountEmail}</code> as <strong>Viewer</strong>.</li><li>Come back here and press <strong>Read Google sheet now</strong>.</li></ol>}</div>}
            <div className="flex flex-wrap gap-3"><SpreadsheetCheckButton sourceId={source.id} />{source.sourceRole === "HUMAN_MIRROR" && <SpreadsheetArchiveButton sourceId={source.id} />}{isWorkoutBuilder && <WorkoutBuilderImportButton sourceId={source.id} />}</div>
          </div>
          {isWorkoutBuilder && <div className="border-t border-field-line bg-field-mist px-5 py-4 text-sm"><strong>Workout-builder piping:</strong> Exercise Library updates shared exercise records. Session 1–4 publish a new revision of this workbook&apos;s linked app program. Previous revisions and completed workout logs stay intact.</div>}
          {tabs.length > 0 && <div className="border-t border-field-line"><div className="px-5 pt-4"><h3 className="font-black">Live readout from Google</h3><p className="text-sm text-field-muted">These tab names and grid sizes came from the workbook’s latest read.</p></div><div className="mt-3 divide-y divide-[#E4E1D9]">{tabs.map((tab) => <div key={tab.sheetId} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[1fr_140px_140px]"><strong>{tab.title}</strong><span>{tab.gridProperties?.rowCount || 0} total rows</span><span>{tab.gridProperties?.columnCount || 0} total columns</span></div>)}</div></div>}
          {latest && <div className="border-t border-field-line px-5 py-4"><h3 className="font-black">Latest check</h3><p className="text-sm text-field-support-ink">{latest.issues.length ? `${latest.issues.length} issue${latest.issues.length === 1 ? "" : "s"}` : "No structural issues."}</p>{latest.issues.map((issue) => <p key={issue.id} className="mt-1 text-sm"><strong>{issue.severity}:</strong> {issue.message}</p>)}</div>}
          {source.sourceRole === "HUMAN_MIRROR" && <div className="border-t border-field-line px-5 py-4"><h3 className="font-black">Mirror safety</h3><p className="text-sm text-field-support-ink">Create and verify a fresh archive before publishing. Mirror changes are sent as one update. {source.archives[0] ? `Last archive: ${when(source.archives[0].createdAt)}.` : "No Drive archive has been created yet."}</p></div>}
        </section>;
      })}
      {!sources.length && <section className="rounded-2xl border border-dashed border-field-stone bg-white p-6 text-sm">No workbooks registered yet. Add the original workbook above, then add its safety copy.</section>}
    </div>

    <section className="my-6 overflow-hidden rounded-2xl border border-field-line bg-white"><div className="border-b border-field-line p-5"><p className="text-xs font-black tracking-widest text-field-forest">LEGACY TEMPLATE RULES — NOT A LIVE READOUT</p><h2 className="mt-1 font-black">Original 11-tab DWC template</h2><p className="text-sm text-field-muted">These ranges remain supported for the original nutrition and training workbook. Workout Builder files are detected separately from their Exercise Library and Session tabs.</p></div><div className="divide-y divide-[#E4E1D9]">{trainerWorkbook.sheets.map((sheet) => <div key={sheet.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[1fr_180px_120px]"><strong>{sheet.title}</strong><span className="text-field-support-ink">{sheet.kind}</span><code>{sheet.range}</code></div>)}</div></section>

    <section className="mb-6 rounded-2xl border border-field-line bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-black tracking-widest text-field-forest">LOOKUP READINESS</p><h2 className="mt-1 text-xl font-black">Sheet → SQL → app</h2><p className="mt-1 text-sm text-field-muted">Jon supplies source values. Approved imports update SQL; program dropdowns read SQL records.</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-field-surface-muted px-3 py-1 text-sm font-bold">{exerciseCount} exercises in SQL</span><span className="rounded-full bg-field-surface-muted px-3 py-1 text-sm font-bold">{intensityCount} intensities in SQL</span></div></div><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="border-y border-field-line bg-field-mist text-xs uppercase tracking-wide text-field-muted"><tr><th className="p-3">Lookup</th><th>Source tab</th><th>Already present</th><th>Still needed</th><th>App result</th></tr></thead><tbody>{readinessRows.map((row) => <tr key={row.area} className="border-b border-field-line align-top"><td className="p-3 font-black">{row.area}</td><td className="py-3 pr-4">{row.source}</td><td className="py-3 pr-4 text-field-support-ink">{row.present}</td><td className="py-3 pr-4 font-semibold">{row.missing}</td><td className="py-3 text-field-support-ink">{row.result}</td></tr>)}</tbody></table></div><div className="mt-5 flex flex-wrap gap-3"><Link href="/api/data-sync/templates/exercise" className="rounded-lg bg-field-forest px-4 py-2.5 text-sm font-black text-white">Download exercise columns</Link><Link href="/training-library" className="rounded-lg border border-field-stone px-4 py-2.5 text-sm font-black">Open app library</Link></div></section>
  </>;
}
