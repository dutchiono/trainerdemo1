"use client";
import { LegalLinks } from "@/components/LegalLinks";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { athleteTermsPath, athleteTermsVersion } from "@/lib/athlete-terms";
import { useRouter } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";
import { accessUrlToken, pilotInviteUrlToken } from "@/lib/access-url-token";

type Mode = "login" | "register" | "forgot" | "verify" | "reset";
const input = "mt-1 w-full rounded-xl border border-field-line bg-white px-4 py-3 text-field-forest";
const primary = "w-full rounded-full bg-field-forest px-5 py-3 font-bold text-field-mist disabled:opacity-50";
const headings: Record<Mode,string> = { login: "Welcome back", register: "Create your account", forgot: "Reset your password", verify: "Finish creating your account", reset: "Choose a new password" };

export function AthleteAccessForm({ mode, inviteRequired = false }: { mode: Mode; inviteRequired?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [complete, setComplete] = useState(false);
  const needsToken = mode === "reset" || mode === "verify";
  const isInviteSignup = mode === "register" && inviteRequired;
  const [link, setLink] = useState<{ token: string }>();
  useEffect(() => {
    if (!needsToken && !isInviteSignup) return;
    function readLink() {
      const parsed = (isInviteSignup ? pilotInviteUrlToken : accessUrlToken)(window.location.href);
      if (parsed.replacementUrl) window.history.replaceState(window.history.state, "", parsed.replacementUrl);
      // Keep the secret after scrubbing in Strict Mode. If a new invitation
      // is opened on the same page, replace it with the new link's result.
      setLink(previous => parsed.replacementUrl ? { token: parsed.token } : previous ?? { token: parsed.token });
    }
    readLink();
    if (isInviteSignup) window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, [needsToken, isInviteSignup]);
  const token = link?.token ?? "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsToken && !token) return;
    const form = new FormData(event.currentTarget);
    const inviteCode = isInviteSignup ? token || String(form.get("inviteCode") ?? "").trim() : undefined;
    if (isInviteSignup && !inviteCode) { setError("Open the invitation link from your coach to create your account."); return; }
    const isNewAccount = mode === "register" || mode === "verify";
    const acceptedTermsVersion = form.get("acceptTerms") === "yes" && isNewAccount ? athleteTermsVersion : undefined;
    if (isNewAccount && !acceptedTermsVersion) { setError("Accept the Terms of Service to create your account."); return; }
    setBusy(true); setError("");
    try {
      if (mode === "login") {
        const result = await signIn("credentials", { email: form.get("email"), password: form.get("password"), portal: "client", redirect: false });
        if (!result?.ok || result.error) throw new Error("Could not sign in with those athlete credentials.");
        router.replace("/dashboard"); router.refresh(); return;
      }
      if (mode === "register") {
        const response = await fetch("/api/client-access/register", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ firstName: form.get("firstName"), lastName: form.get("lastName"), email: form.get("email"), password: form.get("password"), acceptedTermsVersion, inviteCode }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not create your account.");
        const result = await signIn("credentials", { email: form.get("email"), password: form.get("password"), portal: "client", redirect: false });
        if (!result?.ok || result.error) { router.replace("/client/login"); return; }
        router.replace("/onboarding"); router.refresh(); return;
      }
      const requesting = mode === "forgot";
      const purpose = mode === "verify" ? "SIGNUP" : "RESET";
      const password = String(form.get("password") || "");
      if (!requesting && password !== form.get("confirm")) throw new Error("Passwords do not match.");
      const response = await fetch(requesting ? "/api/client-access/request" : "/api/client-access/complete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requesting ? { email: form.get("email"), purpose } : { token, purpose, password, firstName: form.get("firstName") || undefined, lastName: form.get("lastName") || undefined, acceptedTermsVersion }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Something went wrong. Try again.");
      if (requesting) setSent(true); else setComplete(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    } finally { setBusy(false); }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-field-mist px-5 py-10 text-field-forest">
      <section className="w-full max-w-md">
        <Link href="/client"><BrandWordmark variant="on-light" subtitle="Athlete app" /></Link>
        <h1 className="mt-9 text-3xl font-black tracking-tight">{headings[mode]}</h1>
        {sent ? (
          <div className="mt-5 space-y-5 rounded-2xl border border-field-line bg-white p-5" role="status">
            <strong>Check your email.</strong>
            <p className="text-sm text-field-muted">If this address is eligible, we sent a secure link. Check spam if needed. The link expires in 30 minutes.</p>
            <button type="button" onClick={() => setSent(false)} className="text-sm font-semibold underline">Try again or use a different email</button>
          </div>
        ) : complete ? (
          <div className="mt-5 space-y-5" role="status">
            <p>{mode === "verify" ? "Your athlete account is ready." : "Your password has been updated."}</p>
            <Link href="/client/login" className="block rounded-full bg-field-forest px-5 py-3 text-center font-bold text-white">Sign in</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {(mode === "login" || mode === "register" || mode === "forgot") && <label className="block text-sm font-semibold">Email<input className={input} name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
            {mode === "register" && <p className="text-sm text-field-muted">Create your athlete account and start onboarding. No payment is required.</p>}
            {(mode === "register" || mode === "verify") && <>
              <label className="block text-sm font-semibold">First name<input name="firstName" autoComplete="given-name" required maxLength={80} className={input} /></label>
              <label className="block text-sm font-semibold">Last name<input name="lastName" autoComplete="family-name" required maxLength={80} className={input} /></label>
            </>}
            {isInviteSignup && link && (token
              ? <p className="text-sm text-field-muted" role="status">Invitation link loaded. Use the email your coach invited and choose your own password.</p>
              : <div className="space-y-2 text-sm text-field-muted">
                  <p>Open the signup link from your coach. If the link is missing or expired, ask for a new one.</p>
                  <details>
                    <summary className="cursor-pointer font-semibold">Already have an older invitation code?</summary>
                    <label className="mt-2 block font-semibold">Invitation code<input className={input} name="inviteCode" maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
                  </details>
                </div>)}
            {(mode === "login" || mode === "register" || mode === "verify" || mode === "reset") && <label className="block text-sm font-semibold">Password<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "login" ? 8 : 12} maxLength={72} className={input} /></label>}
            {(mode === "verify" || mode === "reset") && <label className="block text-sm font-semibold">Confirm password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className={input} /></label>}
            {(mode === "register" || mode === "verify") && (
              <label className="flex min-h-11 items-start gap-3 rounded-xl border border-field-line bg-white px-4 py-3 text-sm">
                <input name="acceptTerms" type="checkbox" value="yes" required className="mt-0.5 size-5 shrink-0 accent-field-forest" />
                <span>I agree to the <Link href={athleteTermsPath} target="_blank" rel="noopener noreferrer" className="font-bold underline">Terms of Service<span className="sr-only"> (opens in a new tab)</span></Link>. This does not opt me in to optional data collection.</span>
              </label>
            )}
            {error && <p role="alert" className="trainer-access-error rounded-xl p-3 text-sm">{error}</p>}
            <button disabled={busy || (needsToken && !token)} className={primary}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "forgot" ? "Send secure email link" : mode === "register" || mode === "verify" ? "Create account" : "Update password"}</button>
            {needsToken && link && !token && <p role="alert" className="trainer-access-error rounded-xl p-3 text-sm">This link is missing or invalid. Request a new one.</p>}
          </form>
        )}
        <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-field-forest">
          {mode !== "login" && <Link href="/client/login">Sign in</Link>}
          {mode !== "register" && <Link href="/client/register">Create account</Link>}
          {mode !== "forgot" && <Link href="/client/forgot">Forgot password?</Link>}
          <Link href="/client">Athlete home</Link>
        </div>
        <LegalLinks className="mt-6 border-t border-field-line pt-4 text-sm text-field-forest" />
      </section>
    </main>
  );
}
