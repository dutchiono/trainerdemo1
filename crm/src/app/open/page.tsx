import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { BrandWordmark } from "@/components/BrandLogo";
import { authOptions } from "@/lib/auth";

export default async function InstalledAppEntry() {
  const session = await getServerSession(authOptions);
  if (session?.user) redirect("/dashboard");

  return (
    <main className="grid min-h-svh place-items-center bg-[#123B30] px-6 py-10 text-[#F3F6EE]">
      <div className="w-full max-w-sm">
        <BrandWordmark variant="on-dark" subtitle="Coaching workspace" size={48} />
        <h1 className="mt-10 text-3xl font-black">Open your workspace</h1>
        <div className="mt-6 grid gap-3">
          <Link href="/client" className="rounded-full bg-[#C9F36A] px-6 py-4 text-center font-bold text-[#17231F]">Athlete access</Link>
          <Link href="/login" className="rounded-full border border-[#F3F6EE]/50 px-6 py-4 text-center font-bold">Coach sign-in</Link>
        </div>
      </div>
    </main>
  );
}
