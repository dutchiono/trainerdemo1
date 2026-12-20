import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BuilderFeedback } from "@/components/BuilderFeedback";

const repo = "https://github.com/dutchiono/trainerdemo1";

export default async function BuilderDashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const stagingUrl =
    process.env.STAGING_APP_URL || "https://jontrainer-staging.miono.live";
  const notes = await prisma.builderNote.findMany({
    where: { organizationId: session.user.organizationId },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  return (
    <>
      <PageHeader
        eyebrow="SYSTEM"
        title="Builder dashboard"
        description="Jon's safe path from an idea in Claude to a reviewed staging preview and production launch."
      />
      <section className="mb-6 grid gap-4 lg:grid-cols-3">
        <a
          href={stagingUrl}
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl bg-field-forest p-5 text-field-mist"
        >
          <p className="text-xs font-black uppercase tracking-[.16em] text-field-stone">
            Staging
          </p>
          <strong className="mt-2 block text-xl">Open test app</strong>
          <p className="mt-2 text-sm text-field-mist/70">
            PR work appears here. Real clients do not use this address.
          </p>
        </a>
        <a
          href={`${repo}/pulls`}
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-field-line bg-white p-5"
        >
          <p className="text-xs font-black uppercase tracking-[.16em] text-field-muted">
            GitHub
          </p>
          <strong className="mt-2 block text-xl">Open pull requests</strong>
          <p className="mt-2 text-sm text-field-muted">
            Review what is proposed, what passed, and what is waiting to merge.
          </p>
        </a>
        <Link
          href="/launch-checklist"
          className="rounded-2xl border border-field-line bg-white p-5"
        >
          <p className="text-xs font-black uppercase tracking-[.16em] text-field-muted">
            Launch
          </p>
          <strong className="mt-2 block text-xl">
            Open completion checklist
          </strong>
          <p className="mt-2 text-sm text-field-muted">
            Domain, Stripe, onboarding, programs, security, and first-athlete
            readiness.
          </p>
        </Link>
      </section>

      <section className="rounded-2xl border border-field-line bg-white">
        <div className="border-b border-field-line p-5">
          <h2 className="text-xl font-black">Jon&apos;s workflow</h2>
          <p className="text-sm text-field-muted">
            Claude should walk through these steps and explain each GitHub term
            as it appears.
          </p>
        </div>
        <ol className="divide-y divide-[#E7E4DC]">
          {[
            [
              "1",
              "Describe one change",
              "Tell Claude exactly which nutrition page, wording, calculation, or layout should change. Attach screenshots when useful.",
            ],
            [
              "2",
              "Create a branch",
              "A branch is a safe copy of the code. Name it jon/short-description. Never work directly on main.",
            ],
            [
              "3",
              "Check the work",
              "Claude runs the targeted test, lint, typecheck, and production build. It explains any failure instead of hiding it.",
            ],
            [
              "4",
              "Open a pull request",
              "A PR is a request to review and merge the branch. It does not make the change live for real clients.",
            ],
            [
              "5",
              "Use the staging link",
              "The PR automatically publishes to the test app. Jon checks desktop and phone and adds screenshots or notes to the PR.",
            ],
            [
              "6",
              "Approve and merge",
              "Miono reviews the change. Merging into main publishes the approved version to production.",
            ],
          ].map(([number, title, detail]) => (
            <li key={number} className="grid gap-3 p-5 sm:grid-cols-[48px_1fr]">
              <span className="grid size-10 place-items-center rounded-full bg-field-mist font-black text-field-forest">
                {number}
              </span>
              <div>
                <strong className="text-field-forest">{title}</strong>
                <p className="mt-1 text-sm text-field-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-black">Leave a builder note</h2>
        <p className="mt-1 text-sm text-field-muted">Jon or Claude can record what the data or workflow should do. The note stays here even if GitHub is not configured.</p>
        <div className="mt-3"><BuilderFeedback /></div>
        {notes.length > 0 && <div className="mt-4 divide-y divide-[#E7E4DC] border-y border-field-line">{notes.map((note) => <article key={note.id} className="py-3"><div className="flex justify-between gap-3"><strong>{note.title}</strong><span className="text-xs text-field-muted">{note.status}</span></div><p className="mt-1 whitespace-pre-wrap text-sm text-field-muted">{note.details}</p>{note.githubIssueUrl && <a href={note.githubIssueUrl} target="_blank" rel="noreferrer" className="text-sm font-bold underline">Open GitHub issue</a>}</article>)}</div>}
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <a
          href={`${repo}/blob/main/CLAUDE.md`}
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-field-line bg-white p-5"
        >
          <strong className="text-lg">Claude instructions</strong>
          <p className="mt-1 text-sm text-field-muted">
            The rules Claude must read before changing this project.
          </p>
        </a>
        <a
          href={`${repo}/blob/main/crm/docs/JON-BUILDER-GUIDE.md`}
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-field-line bg-white p-5"
        >
          <strong className="text-lg">
            Jon&apos;s illustrated builder guide
          </strong>
          <p className="mt-1 text-sm text-field-muted">
            Plain-English branches, commits, pull requests, previews, reviews,
            and merges.
          </p>
        </a>
      </section>
    </>
  );
}
