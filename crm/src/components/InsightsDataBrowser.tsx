import Link from "next/link";
import { browseInsightsData, CUSTOM_VIEWS, DATA_PAGE_SIZE, DATA_SETS, type DataSet, type Variant } from "@/lib/insights-data";

type Params = { data?: string | string[]; view?: string | string[]; page?: string | string[] };

function tabUrl(data: DataSet, view: Variant = "overrides", page = 1) {
  return `/insights?data=${data}${data === "customizations" && view !== "overrides" ? "&view=" + view : ""}${page > 1 ? "&page=" + page : ""}`;
}

function tabStyle(active: boolean) {
  return "rounded-lg border px-3 py-2 text-sm font-bold " + (active
    ? "border-field-forest bg-field-forest text-white"
    : "border-field-stone hover:border-field-forest");
}

export async function InsightsDataBrowser({ actor, params }: { actor: { role: string; organizationId: string }; params: Params }) {
  const data = typeof params.data === "string" && Object.hasOwn(DATA_SETS, params.data) ? params.data as DataSet : "templates";
  const view = typeof params.view === "string" && Object.hasOwn(CUSTOM_VIEWS, params.view) ? params.view as Variant : "overrides";
  const page = typeof params.page === "string" && /^[1-9][0-9]{0,3}$/.test(params.page) ? Number(params.page) : 1;
  const spec = DATA_SETS[data];
  const columns = data === "customizations" ? CUSTOM_VIEWS[view].columns : spec.columns;
  const result = await browseInsightsData(actor, data, view, page).catch(() => null);

  return <section className="mb-8 rounded-xl border border-field-line p-4 sm:p-6" aria-labelledby="insights-data-title">
    <h2 id="insights-data-title" className="text-xl font-black">Data browser</h2>
    <p className="mt-1 text-sm text-field-muted">Browse coaching records across your workspace. This view is read-only. Open a linked athlete or plan to see details in the existing coach screens.</p>
    <nav aria-label="Coaching datasets" className="my-4 flex flex-wrap gap-2">
      {(Object.keys(DATA_SETS) as DataSet[]).map((tab) => <Link key={tab} href={tabUrl(tab)} prefetch={false} aria-current={tab === data ? "page" : undefined} className={tabStyle(tab === data)}>{DATA_SETS[tab].title}</Link>)}
    </nav>
    <details className="mb-4 border-b border-field-line pb-3">
      <summary className="cursor-pointer text-sm font-bold">How the records connect</summary>
      <dl className="mt-2 space-y-2 text-sm">
        {(Object.keys(DATA_SETS) as DataSet[]).map((key) => <div key={key}>
          <dt className="font-bold">{DATA_SETS[key].title}</dt>
          <dd className="break-words text-field-muted"><code>{DATA_SETS[key].tables}</code></dd>
        </div>)}
      </dl>
    </details>
    {data === "customizations" && <nav aria-label="Customization types" className="mb-4 flex flex-wrap gap-2">
      {(Object.keys(CUSTOM_VIEWS) as Variant[]).map((v) => <Link key={v} href={tabUrl(data, v)} prefetch={false} aria-current={view === v ? "page" : undefined} className={tabStyle(view === v)}>{CUSTOM_VIEWS[v].title}</Link>)}
    </nav>}
    <h3 className="text-lg font-bold">{data === "customizations" ? CUSTOM_VIEWS[view].title : spec.title}</h3>
    <p className="my-1 text-sm text-field-muted">{spec.description}</p>
    {data === "check-ins" && <Link href="/check-ins" prefetch={false} className="inline-block text-sm font-bold underline">Open check-in reviews</Link>}
    {result === null ? <p role="alert" className="mt-3 text-sm">Couldn’t load these records. Refresh to try again.</p>
      : result.rows.length === 0 ? <p className="mt-3 text-sm">No records on this page.</p>
      : <div className="mt-3 overflow-x-auto border-y border-field-line">
        <table className="w-full min-w-[46rem] text-left text-sm" aria-label={data === "customizations" ? CUSTOM_VIEWS[view].title : spec.title}>
          <thead><tr>{columns.map((name) => <th key={name} scope="col" className="px-2 py-2 text-xs uppercase text-field-muted">{name}</th>)}</tr></thead>
          <tbody>{result.rows.map((row) => <tr key={row.key} className="border-t border-field-line">
            {row.cells.map((cell, i) => <td key={columns[i]} className="max-w-56 break-words px-2 py-2 align-top">
              {cell !== null && typeof cell === "object"
                ? <Link href={cell.href} prefetch={false} className="font-bold underline underline-offset-2">{cell.text}</Link>
                : cell ?? "—"}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      {page > 1 && <Link href={tabUrl(data, view, page - 1)} prefetch={false} className="font-bold underline">Previous page</Link>}
      {result && result.rows.length > 0 && <span className="text-field-muted">Rows {(page - 1) * DATA_PAGE_SIZE + 1}–{(page - 1) * DATA_PAGE_SIZE + result.rows.length}. Times shown in UTC.</span>}
      {result?.hasMore && page < 9999 && <Link href={tabUrl(data, view, page + 1)} prefetch={false} className="font-bold underline">Next page</Link>}
    </div>
  </section>;
}
