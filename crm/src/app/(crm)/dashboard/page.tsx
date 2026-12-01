import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { getViewMode } from "@/lib/view-mode";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const view = await getViewMode(session.user.role);
  if (view.clientView) {
    const client = await prisma.client.findFirst({
      where: { organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { userId: session.user.id } : { id: view.previewClientId || "" }) },
      include: {
        assignedTrainer: { select: { name: true } },
        programAssignments: { where: { status: "ACTIVE" }, include: { program: { select: { name: true } } }, take: 1 },
        athleteGoals: { where: { status: "ACTIVE" }, orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }], take: 6 },
        checkIns: { orderBy: { submittedAt: "desc" }, take: 1, select: { submittedAt: true, reviewedAt: true } },
        onboardingAgreement: { select: { acknowledgedAt: true } },
        calendarEvents: { where: { startsAt: { gte: new Date() }, status: "SCHEDULED" }, orderBy: { startsAt: "asc" }, take: 3, select: { id: true, title: true, startsAt: true } },
      },
    });
    if (!client) return <><PageHeader eyebrow="MY TRAINING" title="Account setup needed" description="Your login is active, but it is not linked to an athlete profile yet." /></>;
    return <><PageHeader eyebrow="MY TRAINING" title={`${client.firstName}'s dashboard`} description={client.assignedTrainer ? `Coach: ${client.assignedTrainer.name}` : "Coach assignment pending"} /><section className="grid gap-4 md:grid-cols-3"><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Program</p><strong className="mt-2 block">{client.programAssignments[0]?.program.name || "Not assigned"}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Onboarding</p><strong className="mt-2 block">{client.onboardingAgreement ? "Complete" : "Not complete"}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Latest check-in</p><strong className="mt-2 block">{client.checkIns[0] ? (client.checkIns[0].reviewedAt ? "Coach reviewed" : "Submitted") : "None yet"}</strong></article></section><section className="mt-6 grid gap-6 lg:grid-cols-2"><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="font-black">Upcoming</h2>{client.calendarEvents.length ? <div className="mt-3 divide-y divide-[#e8ede8]">{client.calendarEvents.map((event) => <div key={event.id} className="py-3"><strong className="block">{event.title}</strong><time className="text-sm text-[#68736b]">{event.startsAt.toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })}</time></div>)}</div> : <p className="mt-2 text-sm text-[#68736b]">Nothing scheduled.</p>}</article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="font-black">Active goals</h2>{client.athleteGoals.length ? <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">{client.athleteGoals.map((goal) => <li key={goal.id}>{goal.title}</li>)}</ul> : <p className="mt-2 text-sm text-[#68736b]">No goals recorded yet.</p>}</article></section></>;
  }
  const organizationId = session.user.organizationId;
  const [clients, trainers, upcoming, invoices] = await Promise.all([
    prisma.client.count({ where: { organizationId, status: "ACTIVE" } }),
    prisma.user.count({ where: { organizationId, isActive: true, role: { in: ["OWNER", "ADMIN", "TRAINER", "ASSISTANT"] } } }),
    prisma.calendarEvent.count({ where: { organizationId, startsAt: { gte: new Date() }, status: "SCHEDULED" } }),
    prisma.invoice.findMany({ where: { organizationId }, select: { status: true, totalCents: true, amountPaidCents: true } }),
  ]);
  const collected = invoices.reduce((sum, invoice) => sum + invoice.amountPaidCents, 0);
  const outstanding = invoices.filter((invoice) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(invoice.status)).reduce((sum, invoice) => sum + invoice.totalCents - invoice.amountPaidCents, 0);
  const cards = [
    { label: "Active clients", value: clients, href: "/clients?status=ACTIVE", detail: "Open active client roster" },
    { label: "Team members", value: trainers, href: "/team?status=active", detail: "Open active team roster" },
    { label: "Upcoming events", value: upcoming, href: "/calendar?scope=upcoming", detail: "Open upcoming schedule" },
    { label: "Collected", value: `$${(collected / 100).toFixed(2)}`, href: "/billing?view=collected", detail: "Open collected payments" },
    { label: "Outstanding", value: `$${(outstanding / 100).toFixed(2)}`, href: "/billing?view=outstanding", detail: "Open outstanding invoices" },
  ];
  return <><PageHeader eyebrow="OVERVIEW" title="Business dashboard" description="Clients, staff, schedule and billing in one place." /><section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{cards.map((card) => <Link key={card.label} href={card.href} aria-label={`${card.label}: ${card.value}. ${card.detail}`} className="group rounded-2xl border border-[#dce4dc] bg-white p-5 transition hover:-translate-y-0.5 hover:border-[#82a56d] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#47742c]"><p className="text-sm text-[#68736b]">{card.label}</p><strong className="mt-3 block text-2xl text-[#172019]">{card.value}</strong><span className="mt-3 block text-sm font-bold text-[#47742c] opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">View details</span></Link>)}</section></>;
}
