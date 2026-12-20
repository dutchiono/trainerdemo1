import type { ReactNode } from "react";
import { BrandWordmark } from "@/components/BrandLogo";

/** Shared Field treatment for public recovery and unavailable pages. */
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation with no referrer on invalid or expired token URLs. */
export function PublicStatusPage({ title, children, secondary }: {
  title: string;
  children: ReactNode;
  secondary?: { href: string; label: string };
}) {
  return (
    <main className="grid min-h-svh place-items-center bg-field-mist px-5 py-10 text-field-forest">
      <section aria-labelledby="public-status-title" className="w-full max-w-md">
        <BrandWordmark variant="on-light" subtitle="Coaching workspace" />
        <h1 id="public-status-title" className="mt-8 text-3xl font-black">{title}</h1>
        <div className="mt-3 leading-relaxed text-field-support-ink">{children}</div>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/login" referrerPolicy="no-referrer" className="inline-flex min-h-11 items-center rounded-full bg-field-forest px-5 py-2 font-bold text-field-mist">Sign in</a>
          {secondary && <a href={secondary.href} referrerPolicy="no-referrer" className="inline-flex min-h-11 items-center rounded-full border border-field-muted px-5 py-2 font-bold">{secondary.label}</a>}
        </div>
      </section>
    </main>
  );
}
