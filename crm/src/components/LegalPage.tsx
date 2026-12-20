import type { ReactNode } from "react";
import Link from "next/link";
import { LegalLinks } from "@/components/LegalLinks";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-field-mist px-5 py-10 text-field-forest">
      <article className="mx-auto max-w-prose">
        <p className="text-sm font-bold">DeLoCo Training · Coaching workspace</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
        <div className="mt-6 space-y-6 leading-relaxed [&_h2]:text-lg [&_h2]:font-bold [&_h2]:leading-snug [&_p]:mt-2 [&_li]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
        <LegalLinks className="mt-8 border-t border-field-line pt-4 text-sm" />
        <div className="mt-4 flex flex-wrap gap-4 text-sm font-bold">
          <Link href="/client" className="underline underline-offset-2">Athlete home</Link>
          <Link href="/login" className="underline underline-offset-2">Coach sign-in</Link>
        </div>
      </article>
    </main>
  );
}
