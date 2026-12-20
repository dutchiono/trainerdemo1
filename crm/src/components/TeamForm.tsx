"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function TeamForm() {
  const router = useRouter(); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; const response = await fetch("/api/team", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) }); if (!response.ok) return setError((await response.json()).error || "Could not add team member"); form.reset(); setError(""); router.refresh(); }
  return <form onSubmit={submit} className="mb-6 grid gap-3 rounded-2xl border border-field-line bg-white p-5 md:grid-cols-4"><input name="name" required placeholder="Name" className="rounded-lg border border-field-stone px-3 py-2" /><input name="email" type="email" required placeholder="Email" className="rounded-lg border border-field-stone px-3 py-2" /><select name="role" className="rounded-lg border border-field-stone px-3 py-2"><option value="TRAINER">Trainer</option><option value="ASSISTANT">Assistant</option><option value="ADMIN">Admin</option></select><input name="password" type="password" minLength={8} required placeholder="Temporary password" className="rounded-lg border border-field-stone px-3 py-2" /><button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white md:col-start-4">Add member</button>{error && <p className="text-sm text-red-700 md:col-span-4">{error}</p>}</form>;
}
