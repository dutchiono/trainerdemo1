import Link from "next/link";

export function LegalLinks({ className }: { className?: string }) {
  return (
    <footer className={className}>
      <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href="/legal/terms" className="underline underline-offset-2">Terms of Service</Link>
        <Link href="/legal/privacy" className="underline underline-offset-2">Privacy Notice</Link>
      </nav>
    </footer>
  );
}
