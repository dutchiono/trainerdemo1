import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";
import { authOptions } from "@/lib/auth";

export default async function InstalledAppEntry() {
  const session = await getServerSession(authOptions);
  if (session?.user) redirect("/dashboard");

  return (
    <main className="grid min-h-svh place-items-center bg-field-forest px-6 py-10 text-field-mist">
      <div className="w-full max-w-sm">
        <BrandWordmark variant="on-dark" subtitle="Coaching workspace" size={48} />
        <h1 className="mt-10 text-3xl font-black">Open your workspace</h1>
        <div className="mt-6 grid gap-3">
          <Link href="/login" className="rounded-full bg-field-moss px-6 py-4 text-center font-bold text-field-forest">Sign in</Link>
          <Link href="/client" className="rounded-full border border-field-mist/50 px-6 py-4 text-center font-bold">Athlete access</Link>
        </div>
      </div>
    </main>
  );
}
