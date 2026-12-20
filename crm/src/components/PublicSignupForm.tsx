"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { BrandWordmark } from "@/components/BrandLogo";
import { LegalLinks } from "@/components/LegalLinks";
import { athleteTermsPath, athleteTermsVersion } from "@/lib/athlete-terms";
import { publicSignupUrlToken } from "@/lib/access-url-token";

const input = "mt-1 w-full rounded-xl border border-field-line bg-white px-4 py-3 text-field-forest";
const button = "w-full rounded-full bg-field-forest px-5 py-3 font-bold text-white disabled:opacity-50";

export function PublicSignupForm({ mode, embedded = false, emailValue, onEmailChange }: {
  mode: "request" | "complete";
  embedded?: boolean;
  emailValue?: string;
  onEmailChange?: (email: string) => void;
}) {
  const [verification, setVerification] = useState<{ token: string }>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (mode !== "complete") return;
    const readLink = () => {
      const result = publicSignupUrlToken(window.location.href);
      if (result.replacementUrl) window.history.replaceState(window.history.state, "", result.replacementUrl);
      setVerification(prev => result.replacementUrl ? { token: result.token } : prev ?? { token: "" });
    };
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");
    if (mode === "complete" && (!verification?.token || form.get("acceptTerms") !== "yes")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/client-access/public-signup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "request" ? { action: "request", email: form.get("email") } : {
          action: "complete", token: verification?.token, firstName: form.get("firstName"), lastName: form.get("lastName"),
          password, acceptedTermsVersion: athleteTermsVersion,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start signup. Try again.");
      if (mode === "request") { setSent(true); return; }
      const result = await signIn("credentials", { email: data.email, password, portal: "client", redirect: false });
      router.replace(result?.ok && !result.error ? "/onboarding" : "/login");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finish signup.");
    } finally {
      setBusy(false);
    }
  }

  const fields = sent ? <div className={embedded ? "mt-5 space-y-2 rounded-2xl border border-field-stone/60 bg-field-forest-inset p-5" : "mt-5 space-y-2 rounded-2xl border border-field-line bg-white p-5"} role="status">
        <strong>Check your email.</strong>
        <p>If this address can be used for a new account, you’ll get a link. It expires in 30 minutes.</p>
        <button type="button" className="font-semibold underline" onClick={() => { onEmailChange?.(""); setSent(false); }}>Use a different email</button>
      </div> : mode === "complete" && !verification?.token ? <p className="mt-4" role="status">{verification ? "This signup link is missing or invalid." : "Checking signup link…"}</p> :
        <form className="mt-6 space-y-4" onSubmit={submit}>
          {mode === "request" ? <label className="block text-sm font-semibold">Email<input className={embedded ? "mt-1 w-full rounded-xl border border-field-stone bg-field-forest-inset px-4 py-3 text-field-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-field-moss" : input} name="email" type="email" autoComplete="email" value={emailValue} onChange={onEmailChange && (event => onEmailChange(event.target.value))} maxLength={254} required /></label> : <>
            <label className="block text-sm font-semibold">First name<input name="firstName" autoComplete="given-name" maxLength={80} required className={input} /></label>
            <label className="block text-sm font-semibold">Last name<input name="lastName" autoComplete="family-name" maxLength={80} required className={input} /></label>
            <label className="block text-sm font-semibold">Choose a password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required className={input} /></label>
            <label className="flex items-start gap-3 text-sm">
              <input name="acceptTerms" type="checkbox" value="yes" required className="mt-0.5 size-5 accent-field-forest" />
              <span>I agree to the <Link href={athleteTermsPath} target="_blank" rel="noopener noreferrer" className="font-bold underline">Terms of Service</Link>. This does not opt me in to optional data collection.</span>
            </label>
          </>}
          {error && <p role="alert" className={embedded ? "text-sm text-[#f1b2ac]" : "text-sm text-red-800"}>{error}</p>}
          <button type="submit" disabled={busy} className={embedded ? "w-full rounded-full bg-field-moss px-5 py-3 font-bold text-field-forest hover:bg-field-mist disabled:opacity-60" : button}>{busy ? "Please wait…" : mode === "request" ? "Send verification link" : "Create account"}</button>
        </form>;
  if (embedded) return fields;
  return <main className="grid min-h-screen place-items-center bg-field-mist px-5 py-10 text-field-forest">
    <section className="w-full max-w-md">
      <Link href="/client"><BrandWordmark variant="on-light" subtitle="Athlete app" /></Link>
      <h1 className="mt-9 text-3xl font-black">{mode === "request" ? "Create your account" : "Finish creating your account"}</h1>
      {fields}
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-field-forest">
        {mode === "complete" && <Link href="/client/register">Request a new link</Link>}
        <Link href="/login">Sign in</Link>
        <Link href="/client/forgot">Forgot password?</Link>
      </div>
      <LegalLinks className="mt-6 border-t border-field-line pt-4 text-sm text-field-forest" />
    </section>
  </main>;
}
