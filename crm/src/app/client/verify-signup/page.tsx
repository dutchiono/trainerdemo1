import type { Metadata } from "next";
import Link from "next/link";
import { PublicSignupForm } from "@/components/PublicSignupForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
export default function Page() {
  return requiresAthleteInvite() ? <main className="mx-auto max-w-md p-8">
    <h1 className="text-2xl font-black">Public signup is not enabled.</h1>
    <Link href="/login">Sign in</Link>
  </main> : <PublicSignupForm mode="complete" />;
}
