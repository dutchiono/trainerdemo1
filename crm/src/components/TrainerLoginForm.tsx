"use client";

import { LegalLinks } from "@/components/LegalLinks";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";

export function TrainerLoginForm({ demoEmail, demoPassword }: { demoEmail: string; demoPassword: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const result = await signIn("credentials", {
        email: form.get("email"), password: form.get("password"), portal: "unified", redirect: false,
      });
      if (!result?.ok || result.error) throw new Error("Email or password is incorrect.");
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally { setLoading(false); }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#2A2926] px-5 py-12 text-[#EEF0EA]">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl border border-[#BDB2A1]/25 bg-[#33312D] p-8 shadow-2xl"
      >
        <div className="mb-8">
          <BrandWordmark variant="on-dark" subtitle="Coaching workspace" size={42} />
        </div>

        <h1 className="mb-2 text-2xl font-bold">Sign in</h1>
        <p className="mb-6 text-sm text-[#EEF0EA]/80">Coaches and athletes use the same sign-in.</p>

        <label htmlFor="sign-in-email" className="mb-2 block text-sm font-semibold text-[#EEF0EA]">Email</label>
        <input
          id="sign-in-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          defaultValue={demoEmail}
          className="mb-5 w-full rounded-xl border border-[#BDB2A1]/30 bg-[#23221F] px-4 py-3 text-[#EEF0EA] focus:border-[#BDB2A1] focus:outline-none"
        />

        <label htmlFor="sign-in-password" className="mb-2 block text-sm font-semibold text-[#EEF0EA]">Password</label>
        <input
          id="sign-in-password"
          name="password"
          type="password"
          minLength={8}
          required
          autoComplete="current-password"
          defaultValue={demoPassword}
          className="mb-5 w-full rounded-xl border border-[#BDB2A1]/30 bg-[#23221F] px-4 py-3 text-[#EEF0EA] focus:border-[#BDB2A1] focus:outline-none"
        />

        {error && <p role="alert" className="mb-4 text-sm text-[#f1b2ac]">{error}</p>}

        <button
          disabled={loading}
          className="w-full rounded-full bg-[#EEF0EA] px-4 py-3 font-bold text-[#2A2926] transition hover:bg-[#e1e4dc] disabled:opacity-60"
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm underline underline-offset-4">
          <Link href="/client/register">Create athlete account</Link>
          <Link href="/client/forgot">Athlete password reset</Link>
        </div>
        <LegalLinks className="mt-4 border-t border-[#BDB2A1]/25 pt-4 text-sm" />
      </form>
    </main>
  );
}
