import Link from "next/link";
import { BrandWordmark } from "@/components/BrandLogo";

const pages = [
  { name: "Main landing", path: "/", description: "This directory — all testing and access links." },
  { name: "Athlete landing", path: "/client", description: "Standalone client-only entrance to share with athletes." },
  { name: "Athlete signup", path: "/client/register", description: "Register a real athlete account and test verification email." },
  { name: "Password recovery", path: "/client/forgot", description: "Request a password reset email and test account recovery." },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#F3F6EE] text-[#17231F]">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
        <BrandWordmark variant="on-light" subtitle="Workspace & testing directory" />
        <header className="mt-12">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#185B47]">Access directory</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">JMDeLoCoaching</h1>
          <p className="mt-3 text-base leading-relaxed text-[#626B64]">Coaches and athletes sign in here to open their own workspace.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login" className="rounded-full bg-[#185B47] px-6 py-3 font-bold text-white hover:bg-[#123B30]">Sign in</Link>
            <Link href="/client/register" className="rounded-full border border-[#185B47] px-6 py-3 font-bold text-[#185B47]">Create athlete account</Link>
          </div>
        </header>
        <section aria-label="All access links" className="mt-8 overflow-hidden rounded-2xl border border-[#C9D0C5] bg-white">
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 border-b border-[#C9D0C5] bg-[#E8EDE3] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#185B47] sm:px-6 sm:text-sm">
            <span>Page</span><span>Live</span><span>Staging</span>
          </div>
          <ul className="divide-y divide-[#E0E5DB]">
            {pages.map((page) => (
              <li key={page.path} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-5 sm:px-6">
                <div className="min-w-0">
                  <h2 className="font-bold">{page.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#626B64] sm:text-sm">{page.description}</p>
                </div>
                <Link href={"https://delocotraining.miono.live" + page.path} aria-label={"Open live " + page.name} className="rounded-lg bg-[#185B47] px-3 py-2 text-sm font-semibold text-white hover:bg-[#123B30]">Open</Link>
                <Link href={"https://delocotraining-staging.miono.live" + page.path} aria-label={"Open staging " + page.name} className="rounded-lg border border-[#185B47] px-3 py-2 text-sm font-semibold text-[#185B47] hover:bg-[#E8EDE3]">Open</Link>
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-5 text-sm leading-relaxed text-[#626B64]">Use staging for test accounts and email-flow testing. To test an athlete while keeping the trainer workspace open, use a separate browser profile or private window.</p>
        <section className="mt-8 rounded-2xl bg-[#123B30] p-5 text-[#F3F6EE]">
          <h2 className="font-bold">Share with athletes</h2>
          <p className="mt-2 text-sm text-[#F3F6EE]/80">Send athletes directly to their own entrance:</p>
          <Link href="https://delocotraining.miono.live/client" className="mt-3 block break-all font-semibold text-[#C9F36A] underline">https://delocotraining.miono.live/client</Link>
        </section>
      </div>
    </main>
  );
}
