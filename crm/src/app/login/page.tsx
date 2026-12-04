"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const result = await signIn("credentials", {
      email: form.get("email"),
      password: form.get("password"),
      redirect: false,
    });
    setLoading(false);
    if (result?.error) return setError("Email or password is incorrect.");
    router.push(new URLSearchParams(window.location.search).get("callbackUrl") || "/dashboard");
    router.refresh();
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#2A2926] px-5 py-12 text-[#EEF0EA]">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl border border-[#BDB2A1]/25 bg-[#33312D] p-8 shadow-2xl"
      >
        <div className="mb-8">
          <BrandWordmark variant="on-dark" subtitle="@delo_lifts · Coaching workspace" size={42} />
        </div>

        <div className="mb-5 rounded-xl border border-[#BDB2A1]/25 bg-[#2A2926]/70 p-3.5 text-sm text-[#EEF0EA]/85">
          Interactive demo account. Changes are saved to the server database.
        </div>

        <label className="mb-2 block text-sm font-semibold text-[#EEF0EA]">Email</label>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue="demo@jontrainer.miono.live"
          className="mb-5 w-full rounded-xl border border-[#BDB2A1]/30 bg-[#23221F] px-4 py-3 text-[#EEF0EA] focus:border-[#BDB2A1] focus:outline-none"
        />

        <label className="mb-2 block text-sm font-semibold text-[#EEF0EA]">Password</label>
        <input
          name="password"
          type="password"
          minLength={8}
          required
          autoComplete="current-password"
          defaultValue="demo1234"
          className="mb-5 w-full rounded-xl border border-[#BDB2A1]/30 bg-[#23221F] px-4 py-3 text-[#EEF0EA] focus:border-[#BDB2A1] focus:outline-none"
        />

        {error && <p className="mb-4 text-sm text-[#f1b2ac]">{error}</p>}

        <button
          disabled={loading}
          className="w-full rounded-full bg-[#EEF0EA] px-4 py-3 font-bold text-[#2A2926] transition hover:bg-[#e1e4dc] disabled:opacity-60"
        >
          {loading ? "Signing in…" : "Open workspace"}
        </button>
      </form>
    </main>
  );
}
