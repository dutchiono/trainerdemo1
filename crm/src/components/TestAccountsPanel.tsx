"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";

type TestAthlete = { id: string; name: string; status: string; createdAt: string };
type Action = "create" | "open" | "archive" | "list";

const endpoint = "/api/test-athletes";
const primary = "min-h-11 rounded-lg bg-field-forest px-4 py-2 text-sm font-bold text-field-mist hover:bg-field-forest-raised disabled:opacity-50";
const outlined = "min-h-11 rounded-lg border border-field-forest bg-white px-4 py-2 text-sm font-bold text-field-forest hover:bg-field-mist disabled:opacity-50";
const secondary = "min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-field-forest underline underline-offset-4 disabled:opacity-50";

async function callApi<T>(body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(endpoint, {
    cache: "no-store",
    signal,
    ...(body ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(typeof data?.error === "string" ? data.error : "Could not load test accounts. Try again.");
  }
  return data as T;
}

export function TestAccountsPanel() {
  const [athletes, setAthletes] = useState<TestAthlete[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [listFailed, setListFailed] = useState(false);
  const [pending, setPending] = useState<{ action: Action; id?: string } | null>(null);
  const [remove, setRemove] = useState<TestAthlete | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void callApi<{ athletes: TestAthlete[] }>(undefined, controller.signal)
      .then(({ athletes }) => { if (!controller.signal.aborted) setAthletes(athletes); })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setListFailed(true);
        setError(cause instanceof Error ? cause.message : "Could not load test accounts.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function run(action: Action, callback: () => Promise<void>, id?: string) {
    if (lock.current) return;
    lock.current = true;
    setPending({ action, id });
    setNotice("");
    setError("");
    try { await callback(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete that action."); }
    finally { lock.current = false; setPending(null); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (loading || listFailed || !trimmed) return;
    void run("create", async () => {
      const { athlete } = await callApi<{ athlete: TestAthlete }>({ action: "create", name: trimmed });
      setAthletes((current) => [athlete, ...current]);
      setName("");
      setNotice(athlete.name + " was created.");
    });
  }

  function open(athlete: TestAthlete) {
    void run("open", async () => {
      const { href } = await callApi<{ href: string }>({ action: "open", id: athlete.id });
      if (href !== "/dashboard") throw new Error("Could not open the test view. Try again.");
      window.location.assign("/dashboard");
    }, athlete.id);
  }

  function archive(athlete: TestAthlete) {
    void run("archive", async () => {
      const result = await callApi<{ ok: boolean }>({ action: "archive", id: athlete.id });
      if (!result.ok) throw new Error("Could not remove the test account.");
      setAthletes((current) => current.filter((item) => item.id !== athlete.id));
      setRemove(null);
      setNotice(athlete.name + " was removed.");
    }, athlete.id);
  }

  function retryList() {
    void run("list", async () => {
      const result = await callApi<{ athletes: TestAthlete[] }>();
      setAthletes(result.athletes);
      setListFailed(false);
    });
  }

  return (
    <div className="grid max-w-3xl gap-5">
      <div className="rounded-xl border-l-4 border-field-fern bg-white p-4 text-sm leading-relaxed text-field-forest">
        <strong className="block">For testing only</strong>
        <p className="mt-1">Use made-up names, not client information. Test accounts don’t need an email or password.</p>
        <p className="mt-1">Test views are read-only. You stay signed in as a coach and can exit the test view at any time.</p>
      </div>
      <section aria-labelledby="test-create-heading" className="rounded-xl border border-field-line bg-white p-4 sm:p-5">
        <h2 id="test-create-heading" className="text-lg font-bold text-field-forest">Create a test account</h2>
        <form onSubmit={create} className="mt-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label htmlFor="test-account-name" className="block text-sm font-semibold text-field-forest">Test account name</label>
            <input id="test-account-name" value={name} onChange={(event) => setName(event.target.value)}
              required maxLength={80} autoComplete="off" placeholder="Example: Sample Athlete"
              className="min-h-11 w-full rounded-lg border border-field-stone bg-field-mist px-3 py-2 text-base text-field-forest"
              disabled={Boolean(pending) || loading || listFailed} />
          </div>
          <button type="submit" className={primary} disabled={!name.trim() || Boolean(pending) || loading || listFailed}>
            {pending?.action === "create" ? "Creating…" : "Create test account"}
          </button>
        </form>
      </section>

      {notice && <p role="status" className="text-sm font-semibold text-field-forest">{notice}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{error}</p>}

      <section aria-labelledby="test-list-heading" aria-busy={loading || pending?.action === "list"}
        className="rounded-xl border border-field-line bg-white p-4 sm:p-5">
        <h2 id="test-list-heading" className="text-lg font-bold text-field-forest">Your test athletes</h2>
        {loading ? <p role="status" className="mt-2 text-sm text-field-muted">Loading test accounts…</p>
          : listFailed ? <button type="button" onClick={retryList} className={outlined + " mt-3"} disabled={Boolean(pending)}>Retry</button>
          : athletes.length === 0 ? <p className="mt-2 text-sm text-field-muted">No test accounts yet.</p>
          : <ul className="mt-2 divide-y divide-field-line">
              {athletes.map((athlete) => (
                <li key={athlete.id} className="grid min-w-0 gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-field-forest">{athlete.name}</p>
                    <span className="mt-1 inline-block rounded bg-field-mist px-2 py-1 text-xs font-semibold text-field-forest">Test athlete</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={outlined} onClick={() => open(athlete)}
                      aria-label={"Open test view for " + athlete.name} disabled={Boolean(pending) || Boolean(remove)}>
                      {pending?.action === "open" && pending.id === athlete.id ? "Opening…" : "Open test view"}
                    </button>
                    <Link className={outlined + " inline-flex items-center"} href={"/client-editor?testAccount=" + encodeURIComponent(athlete.id)}
                      aria-label={"Assign program to " + athlete.name}>Assign program</Link>
                    <button type="button" className={secondary} onClick={() => setRemove(athlete)}
                      aria-label={"Remove " + athlete.name} disabled={Boolean(pending) || Boolean(remove)}>Remove</button>
                  </div>
                  {remove?.id === athlete.id && <section aria-label="Confirm removal" className="rounded-lg border border-field-line bg-field-mist p-3 sm:col-span-2">
                    <p className="break-words text-sm text-field-forest">Remove <strong>{athlete.name}</strong> from your test list?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => setRemove(null)} className={outlined} disabled={Boolean(pending)}>Cancel</button>
                      <button type="button" onClick={() => archive(athlete)} className={primary} disabled={Boolean(pending)}>
                        {pending?.action === "archive" ? "Removing…" : "Confirm removal"}
                      </button>
                    </div>
                  </section>}
                </li>
              ))}
            </ul>}
      </section>
    </div>
  );
}
