import { LegalLinks } from "@/components/LegalLinks";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { BrandWordmark } from "@/components/BrandLogo";

export default async function AthleteLanding() {
  const session = await getServerSession(authOptions);
  const athlete = session?.user?.role === "CLIENT";
  return (
    <main className="min-h-screen bg-[#123B30] text-[#F3F6EE]">
      <div className="mx-auto flex min-h-screen max-w-xl flex-col px-6 py-9">
        <BrandWordmark variant="on-dark" subtitle="Athlete app" size={48} />
        <section className="my-auto py-14">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#C9F36A]">Your training starts here</p>
          <h1 className="mt-4 text-5xl font-black tracking-tight">Show up.<br />Get stronger.</h1>
          <p className="mt-5 text-lg text-[#F3F6EE]/80">Your workouts, daily nutrition and habits, and coach feedback — all in one place.</p>
          <div className="mt-10 grid gap-3">
            {athlete ? <Link href="/dashboard" className="rounded-full bg-[#C9F36A] px-6 py-4 text-center font-bold text-[#17231F]">Open my coaching</Link> : <>
              <Link href="/client/register" className="rounded-full bg-[#C9F36A] px-6 py-4 text-center font-bold text-[#17231F]">Create athlete account</Link>
              <Link href="/client/login" className="rounded-full border border-[#F3F6EE]/50 px-6 py-4 text-center font-bold">Sign in</Link>
            </>}
          </div>
        </section>
        <p className="text-xs text-[#F3F6EE]/60">Your account is personal. Use the same email you use with your coach.</p>
        <LegalLinks className="mt-4 text-xs text-[#F3F6EE]" />
      </div>
    </main>
  );
}
