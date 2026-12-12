import Link from "next/link";
import { BrandWordmark } from "@/components/BrandLogo";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#F3F6EE] text-[#17231F]">
      <div className="mx-auto max-w-5xl px-6 py-8 md:py-12">
        <header className="flex items-center justify-between gap-4">
          <BrandWordmark variant="on-light" />
          <Link href="/admin" className="text-sm font-semibold underline underline-offset-4">Trainer workspace</Link>
        </header>
        <section className="mx-auto max-w-3xl py-16 md:py-24">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#185B47]">JMDeLoCoaching</p>
          <h1 className="mt-4 text-5xl font-black tracking-tight md:text-7xl">Your coaching.<br />One place.</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#626B64]">Training, nutrition, habits and check-ins. Choose the athlete app or the trainer workspace.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <Link href="/client" className="rounded-3xl bg-[#123B30] p-7 text-[#F3F6EE] shadow-lg">
              <h2 className="text-2xl font-bold">Athlete app</h2>
              <p className="mt-2 text-sm text-[#F3F6EE]/80">Create your own account or sign in to your coaching plan.</p>
              <span className="mt-6 block font-semibold text-[#C9F36A]">Enter athlete app ›</span>
            </Link>
            <Link href="/admin" className="rounded-3xl border border-[#C9D0C5] bg-white p-7">
              <h2 className="text-2xl font-bold">Trainer workspace</h2>
              <p className="mt-2 text-sm text-[#626B64]">Manage athletes and switch between trainer and client preview.</p>
              <span className="mt-6 block font-semibold text-[#185B47]">Open workspace ›</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
