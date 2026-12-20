"use client";
import { FormEvent, useState } from "react";

export function BuilderFeedback() {
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("Saving…"); const form = new FormData(event.currentTarget);
    const response = await fetch("/api/builder-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: form.get("title"), details: form.get("details"), contextType: form.get("contextType"), contextId: form.get("contextId"), openGitHubIssue: form.get("openGitHubIssue") === "on" }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return setMessage(body.error || "Could not save");
    setMessage(body.githubIssueUrl ? `Saved and opened: ${body.githubIssueUrl}` : body.issueConfigured ? "Saved." : "Saved in the CRM. GitHub issue automation needs GITHUB_ISSUES_TOKEN."); event.currentTarget.reset();
  }
  return <form onSubmit={submit} className="grid gap-3 border-y border-field-line py-4"><div className="grid gap-3 md:grid-cols-3"><input name="title" required placeholder="What does not match your workflow?" className="rounded-lg border border-field-stone px-3 py-2 md:col-span-2"/><select name="contextType" className="rounded-lg border border-field-stone px-3 py-2"><option value="GENERAL">General</option><option value="PROGRAM">Program</option><option value="CLIENT">Client</option><option value="NUTRITION">Nutrition</option><option value="HABIT">Habit</option><option value="DATA">Data / API</option></select></div><input name="contextId" placeholder="Optional client, program, or record ID" className="rounded-lg border border-field-stone px-3 py-2"/><textarea name="details" required rows={5} placeholder="Expected behavior, actual behavior, and any example Claude found." className="rounded-lg border border-field-stone px-3 py-2"/><div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm font-bold"><input name="openGitHubIssue" type="checkbox"/> Also open a GitHub issue</label><button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Save feedback</button></div>{message && <p className="text-sm font-bold">{message}</p>}</form>;
}
