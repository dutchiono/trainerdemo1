"use client";

import { LegalLinks } from "@/components/LegalLinks";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";
import { PublicSignupForm } from "@/components/PublicSignupForm";

export function TrainerLoginForm({ demoEmail, demoPassword, inviteRequired, initialCreating = false }: { demoEmail: string; demoPassword: string; inviteRequired: boolean; initialCreating?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(initialCreating);
  const [email, setEmail] = useState(demoEmail);

  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    }
  }, [creating]);

  const choice = "inline-flex min-h-11 w-full items-center justify-center rounded-xl border px-2 py-2 text-center text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-field-moss disabled:opacity-60";
  const active = "border-field-moss bg-field-moss text-field-forest";
  const inactive = "border-field-stone/60 text-field-mist hover:border-field-moss";
  const switchFlow = (next: boolean) => {
    if (creating !== next) moveFocus.current = true;
    setCreating(next);
    setError("");
  };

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
    <main className="grid min-h-screen place-items-center bg-field-forest px-5 py-12 text-field-mist">
      <section className="w-full max-w-md rounded-3xl border border-field-stone/25 bg-field-forest-raised p-6 shadow-2xl sm:p-8">
        <div className="mb-8">
          <BrandWordmark variant="on-dark" subtitle="Coaching workspace" size={42} />
        </div>

        <div className="mb-6 grid grid-cols-2 gap-2" role="group" aria-label="Account access">
          <button type="button" aria-pressed={!creating} disabled={loading} className={`${choice} ${creating ? inactive : active}`} onClick={() => switchFlow(false)}>I have an account</button>
          {inviteRequired
            ? <Link href="/client/register" className={`${choice} ${inactive}`}>Create account</Link>
            : <button type="button" aria-pressed={creating} disabled={loading} className={`${choice} ${creating ? active : inactive}`} onClick={() => switchFlow(true)}>Create account</button>}
        </div>

        {creating ? <>
          <h1 ref={heading} tabIndex={-1} className="mb-2 text-2xl font-bold focus:outline-none">Create your account</h1>
          <p className="mb-4 text-sm text-field-mist/80">New athletes can start here. Verify your email before choosing a password.</p>
          <PublicSignupForm mode="request" embedded emailValue={email} onEmailChange={setEmail} />
        </> : <form onSubmit={submit}>
          <h1 ref={heading} tabIndex={-1} className="mb-2 text-2xl font-bold focus:outline-none">Sign in</h1>
          <p className="mb-6 text-sm text-field-mist/80">Coaches and athletes use the same sign-in.</p>

          <label htmlFor="sign-in-email" className="mb-2 block text-sm font-semibold text-field-mist">Email</label>
          <input
            id="sign-in-email"
            name="email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={event => setEmail(event.target.value)}
            className="mb-5 w-full rounded-xl border border-field-stone bg-field-forest-inset px-4 py-3 text-field-mist focus:border-field-stone focus:outline-none"
          />

          <label htmlFor="sign-in-password" className="mb-2 block text-sm font-semibold text-field-mist">Password</label>
          <input
            id="sign-in-password"
            name="password"
            type="password"
            minLength={8}
            required
            autoComplete="current-password"
            defaultValue={demoPassword}
            className="mb-5 w-full rounded-xl border border-field-stone bg-field-forest-inset px-4 py-3 text-field-mist focus:border-field-stone focus:outline-none"
          />

          {error && <div className="mb-4 space-y-2">
            <p role="alert" className="text-sm text-[#f1b2ac]">{error}</p>
            <div className="grid grid-cols-2 gap-2">
              {inviteRequired
                ? <Link href="/client/register" className={`${choice} ${inactive}`}>Create an account</Link>
                : <button type="button" className={`${choice} ${inactive}`} onClick={() => switchFlow(true)}>Create an account</button>}
              <Link href="/client/forgot" className={`${choice} ${inactive}`}>Reset password</Link>
            </div>
          </div>}

          <button
            disabled={loading}
            className="w-full rounded-full bg-field-moss px-4 py-3 font-bold text-field-forest transition hover:bg-field-mist disabled:opacity-60"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
          {!error && <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm underline underline-offset-4">
            <Link href="/client/forgot">Athlete password reset</Link>
          </div>}
        </form>}
        <LegalLinks className="mt-4 border-t border-field-stone/25 pt-4 text-sm" />
      </section>
    </main>
  );
}
