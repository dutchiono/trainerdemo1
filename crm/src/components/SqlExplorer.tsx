"use client";

import { FormEvent, useState } from "react";
import { INSIGHT_SQL_PRESETS } from "@/lib/insights-sql";

type Result = { columns?: string[]; rows?: string[][]; error?: string; truncated?: boolean };

export function SqlExplorer({ workspaceWide }: { workspaceWide: boolean }) {
  const [sql, setSql] = useState<string>(INSIGHT_SQL_PRESETS.events);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setResult(null);
    setLoading(true);
    try {
      const response = await fetch("/api/insights/sql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql }),
      });
      setResult(await response.json() as Result);
    } catch {
      setResult({ error: "Couldn’t reach the report. Try again." });
    } finally {
      setLoading(false);
    }
  }

  return <section aria-labelledby="insights-sql-title">
    <h2 id="insights-sql-title" className="text-xl font-black">Read-only SQL</h2>
    <p className="mt-1 text-sm text-field-muted">Query {workspaceWide ? "your workspace’s" : "your assigned athletes’"} coaching activity. Start with an example. You can filter, sort, or limit results without opening raw client records.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={loading} className="rounded-lg border border-field-stone px-3 py-2 text-sm font-bold" onClick={() => { setSql(INSIGHT_SQL_PRESETS.events); setResult(null); }}>Program activity</button>
      <button type="button" disabled={loading} className="rounded-lg border border-field-stone px-3 py-2 text-sm font-bold" onClick={() => { setSql(INSIGHT_SQL_PRESETS.assignments); setResult(null); }}>Assignment status</button>
    </div>
    <form onSubmit={run} className="mt-3">
      <label htmlFor="insights-sql" className="block pb-1 text-sm font-bold">Report query</label>
      <textarea id="insights-sql" value={sql} onChange={(event) => { setSql(event.target.value); setResult(null); }} rows={6} maxLength={1200} disabled={loading} spellCheck={false} className="w-full rounded-lg border border-field-stone bg-field-forest-inset p-3 font-mono text-sm text-white"/>
      <button type="submit" disabled={loading || !sql.trim()} className="mt-2 rounded-lg bg-field-forest px-4 py-2 font-bold text-white">{loading ? "Running…" : "Run query"}</button>
    </form>
    {result?.error && <p role="alert" className="mt-3 border-l-4 border-amber-500 pl-3 text-sm">{result.error}</p>}
    {result?.columns && <div aria-live="polite" className="mt-4 overflow-x-auto border-y border-field-line">
      {result.rows?.length ? <table className="w-full text-left text-sm">
        <thead><tr>{result.columns.map((name) => <th scope="col" key={name} className="p-2">{name}</th>)}</tr></thead>
        <tbody>{result.rows.map((row) => <tr key={row[0]} className="border-t border-field-line">{row.map((cell, column) => <td key={column} className="max-w-sm p-2 font-mono text-xs">{cell}</td>)}</tr>)}</tbody>
      </table> : <p className="p-2 text-sm">No matching records.</p>}
      {result.truncated && <p className="p-2 text-xs">More results match this query. Increase its limit to see more.</p>}
    </div>}
  </section>;
}
