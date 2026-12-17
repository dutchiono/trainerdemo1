import Link from "next/link";
import { BrandWordmark } from "@/components/BrandLogo";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#F3F6EE] text-[#17231F]">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-8 sm:px-8 sm:py-12">
        <BrandWordmark variant="on-light" subtitle="Personal coaching, built around you" />
        <header className="grid flex-1 items-center gap-10 py-16 lg:grid-cols-[1.25fr_.75fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#185B47]">Personal training</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
              Training that fits your goals—and your life.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#626B64]">
              Stay connected with your coach, follow your program, and keep your progress in one focused place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="rounded-full bg-[#185B47] px-6 py-3 font-bold text-white hover:bg-[#123B30]">Sign in</Link>
              <Link href="/client/register" className="rounded-full border border-[#185B47] px-6 py-3 font-bold text-[#185B47] hover:bg-[#E8EDE3]">Create athlete account</Link>
            </div>
            <p className="mt-4 text-sm text-[#626B64]">New athletes need the invitation code supplied by their coach. No payment is required to create an account.</p>
          </div>
          <section aria-label="What you can do" className="rounded-3xl bg-[#123B30] p-7 text-[#F3F6EE] shadow-xl shadow-[#123B30]/10 sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#C9F36A]">Your coaching workspace</p>
            <ul className="mt-6 space-y-5">
              <li><strong className="block text-lg">Follow your plan</strong><span className="mt-1 block text-sm leading-relaxed text-[#F3F6EE]/75">See workouts, schedules, and coach guidance without digging through messages.</span></li>
              <li><strong className="block text-lg">Track real progress</strong><span className="mt-1 block text-sm leading-relaxed text-[#F3F6EE]/75">Log completed work and pick up where you left off.</span></li>
              <li><strong className="block text-lg">Stay in control</strong><span className="mt-1 block text-sm leading-relaxed text-[#F3F6EE]/75">Manage your account and optional wellness information from one place.</span></li>
            </ul>
          </section>
        </header>
        <footer className="flex flex-col gap-3 border-t border-[#C9D0C5] py-6 text-sm text-[#626B64] sm:flex-row sm:items-center sm:justify-between">
          <span>DeLoCo Training · @delo_lifts</span>
          <div className="flex flex-wrap gap-3">
            <Link href="/legal/terms" className="font-semibold text-[#185B47] hover:underline">Terms</Link>
            <Link href="/legal/privacy" className="font-semibold text-[#185B47] hover:underline">Privacy</Link>
            <Link href="/client/forgot" className="font-semibold text-[#185B47] hover:underline">Reset password</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
