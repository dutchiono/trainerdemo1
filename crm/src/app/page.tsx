import Link from "next/link";
import { BrandWordmark } from "@/components/BrandLogo";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="min-h-screen bg-field-mist text-field-forest">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-8 sm:px-8 sm:py-12">
        <BrandWordmark variant="on-light" subtitle="Personal coaching, built around you" />
        <header className="grid flex-1 items-center gap-10 py-16 lg:grid-cols-[1.25fr_.75fr]">
          <div>
            <p className="border-l-2 border-field-fern pl-3 text-xs font-bold uppercase tracking-[.2em] text-field-forest">Personal training</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
              Training that fits your goals—and your life.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-field-muted">
              Stay connected with your coach, follow your program, and keep your progress in one focused place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="rounded-full bg-field-forest px-6 py-3 font-bold text-white hover:bg-field-forest">Sign in</Link>
              <Link href="/client/register" className="rounded-full border border-field-forest px-6 py-3 font-bold text-field-forest hover:bg-field-surface-muted">Create athlete account</Link>
            </div>
            <p className="mt-4 text-sm text-field-muted">{requiresAthleteInvite()
              ? "New athletes need the invitation code supplied by their coach. No payment is required to create an account."
              : "Verify your email to create an athlete account. No payment is required."}</p>
          </div>
          <section aria-label="What you can do" className="rounded-3xl bg-field-forest p-7 text-field-mist shadow-xl shadow-field-forest/10 sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-field-moss">Your coaching workspace</p>
            <ul className="mt-6 space-y-5">
              <li><strong className="block text-lg">Follow your plan</strong><span className="mt-1 block text-sm leading-relaxed text-field-mist/75">See workouts, schedules, and coach guidance without digging through messages.</span></li>
              <li><strong className="block text-lg">Track real progress</strong><span className="mt-1 block text-sm leading-relaxed text-field-mist/75">Log completed work and pick up where you left off.</span></li>
              <li><strong className="block text-lg">Stay in control</strong><span className="mt-1 block text-sm leading-relaxed text-field-mist/75">Manage your account and optional wellness information from one place.</span></li>
            </ul>
          </section>
        </header>
        <footer className="flex flex-col gap-3 border-t border-field-line py-6 text-sm text-field-muted sm:flex-row sm:items-center sm:justify-between">
          <span>DeLoCo Training · @delo_lifts</span>
          <div className="flex flex-wrap gap-3">
            <Link href="/legal/terms" className="font-semibold text-field-forest hover:underline">Terms</Link>
            <Link href="/legal/privacy" className="font-semibold text-field-forest hover:underline">Privacy</Link>
            <Link href="/client/forgot" className="font-semibold text-field-forest hover:underline">Reset password</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
