"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await signIn("credentials", { email: form.get("email"), password: form.get("password"), redirect: false });
    setLoading(false);
    if (result?.error) return setError("Email or password is incorrect.");
    router.push(new URLSearchParams(window.location.search).get("callbackUrl") || "/dashboard");
    router.refresh();
  }

  return <main className="grid min-h-screen place-items-center bg-[#0d1510] px-5 py-12 text-white"><form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#152019] p-8 shadow-2xl"><div className="mb-8 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#c9efad] font-black text-[#132018]">JT</span><div><h1 className="font-bold">Trainer CRM</h1><p className="text-sm text-white/55">Business workspace</p></div></div><div className="mb-5 rounded-xl border border-[#c9efad]/20 bg-[#c9efad]/10 p-3 text-sm text-[#dff5d0]">Interactive demo account. Changes are saved to the server database.</div><label className="mb-2 block text-sm font-semibold">Email</label><input name="email" type="email" required autoComplete="email" defaultValue="demo@jontrainer.miono.live" className="mb-5 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3" /><label className="mb-2 block text-sm font-semibold">Password</label><input name="password" type="password" minLength={8} required autoComplete="current-password" defaultValue="demo1234" className="mb-5 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3" />{error && <p className="mb-4 text-sm text-red-300">{error}</p>}<button disabled={loading} className="w-full rounded-xl bg-[#c9efad] px-4 py-3 font-bold text-[#132018] disabled:opacity-60">{loading ? "Signing in…" : "Open CRM"}</button></form></main>;
}
