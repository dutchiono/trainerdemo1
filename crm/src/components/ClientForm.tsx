"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function ClientForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    const response = await fetch("/api/clients", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    if (!response.ok) return setError((await response.json()).error || "Could not add client");
    form.reset();
    router.refresh();
  }
  return <form onSubmit={submit} className="mb-6 grid gap-3 rounded-2xl border border-field-line bg-white p-5 sm:grid-cols-2 lg:grid-cols-5"><input name="firstName" required placeholder="First name" className="rounded-lg border border-field-stone px-3 py-2" /><input name="lastName" required placeholder="Last name" className="rounded-lg border border-field-stone px-3 py-2" /><input name="email" type="email" placeholder="Email" className="rounded-lg border border-field-stone px-3 py-2" /><input name="phone" placeholder="Phone" className="rounded-lg border border-field-stone px-3 py-2" /><button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Add client</button>{error && <p className="text-sm text-red-700 sm:col-span-2 lg:col-span-5">{error}</p>}</form>;
}
