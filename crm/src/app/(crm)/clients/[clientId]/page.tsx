import Link from "next/link";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";

function date(value: Date | null | undefined) {
  return value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" }).format(value) : "—";
}

export default async function ClientPage({ params }: { params: Promise<{ clientId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const { clientId } = await params;
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: session.user.organizationId },
    include: {
      assignedTrainer: { select: { name: true } },
      programAssignments: { where: { status: "ACTIVE" }, include: { program: { select: { id: true, name: true, durationWeeks: true } }, _count: { select: { workoutSessions: true } } }, orderBy: { startsOn: "desc" } },
      athleteGoals: { where: { status: "ACTIVE" }, orderBy: [{ horizon: "asc" }, { sortOrder: "asc" }] },
      calendarEvents: { where: { startsAt: { gte: new Date() }, status: "SCHEDULED" }, orderBy: { startsAt: "asc" }, take: 5 },
      checkIns: { orderBy: { submittedAt: "desc" }, take: 5, select: { id: true, submittedAt: true, reviewedAt: true, painLevel: true, weekReflection: true } },
      invoices: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, number: true, status: true, totalCents: true, amountPaidCents: true, dueAt: true } },
      onboardingAgreement: { select: { acknowledgedAt: true } },
    },
  });
  if (!client) notFound();
  const fullName = `${client.firstName} ${client.lastName}`;
  return <>
    <div className="mb-5"><Link href="/clients" className="text-sm font-bold text-[#47742c] underline">All clients</Link></div>
    <div className="flex flex-wrap items-start justify-between gap-4"><PageHeader eyebrow="CLIENT" title={fullName} description={`${client.status.toLowerCase()} · ${client.assignedTrainer?.name || "No trainer assigned"}`} /><div className="flex flex-wrap gap-2"><form action="/api/view-mode/client"><input type="hidden" name="clientId" value={client.id} /><button className="rounded-lg border border-[#91a494] bg-white px-4 py-2 font-bold">Open client view</button></form><Link href={`/workouts?clientId=${client.id}`} className="rounded-lg bg-[#172019] px-4 py-2 font-bold text-white">Assign workout</Link></div></div>

    <section className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4"><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Email</p><strong className="mt-2 block break-all">{client.email || "Not supplied"}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Phone</p><strong className="mt-2 block">{client.phone || "Not supplied"}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Joined</p><strong className="mt-2 block">{date(client.joinedAt)}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><p className="text-sm text-[#68736b]">Onboarding</p><strong className="mt-2 block">{client.onboardingAgreement ? "Complete" : "Not complete"}</strong></article></section>

    <div className="grid gap-6 xl:grid-cols-2">
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="text-xl font-black">Workout programs</h2>{client.programAssignments.length ? <div className="mt-3 divide-y divide-[#e8ede8]">{client.programAssignments.map((assignment) => <article key={assignment.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><strong className="block">{assignment.program.name}</strong><span className="text-sm text-[#68736b]">Started {date(assignment.startsOn)} · {assignment._count.workoutSessions} logged workouts</span></div><Link href={`/workouts/programs/${assignment.program.id}`} className="font-bold text-[#47742c] underline">Edit program</Link></div></article>)}</div> : <p className="mt-2 text-sm text-[#68736b]">No active workout program.</p>}</section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="text-xl font-black">Goals</h2>{client.athleteGoals.length ? <div className="mt-3 divide-y divide-[#e8ede8]">{client.athleteGoals.map((goal) => <article key={goal.id} className="py-3"><strong className="block">{goal.title}</strong><span className="text-sm text-[#68736b]">{goal.horizon.replaceAll("_", " ")}{goal.targetDate ? ` · Target ${date(goal.targetDate)}` : ""}</span></article>)}</div> : <p className="mt-2 text-sm text-[#68736b]">No active goals.</p>}</section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="text-xl font-black">Upcoming schedule</h2>{client.calendarEvents.length ? <div className="mt-3 divide-y divide-[#e8ede8]">{client.calendarEvents.map((event) => <article key={event.id} className="py-3"><strong className="block">{event.title}</strong><time className="text-sm text-[#68736b]">{event.startsAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}</time></article>)}</div> : <p className="mt-2 text-sm text-[#68736b]">Nothing scheduled.</p>}</section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5"><h2 className="text-xl font-black">Recent check-ins</h2>{client.checkIns.length ? <div className="mt-3 divide-y divide-[#e8ede8]">{client.checkIns.map((checkIn) => <article key={checkIn.id} className="py-3"><div className="flex justify-between gap-3"><strong>{date(checkIn.submittedAt)}</strong><span className="text-sm font-bold">{checkIn.reviewedAt ? "Reviewed" : "Needs review"}</span></div>{checkIn.weekReflection && <p className="mt-1 line-clamp-2 text-sm text-[#68736b]">{checkIn.weekReflection}</p>}</article>)}</div> : <p className="mt-2 text-sm text-[#68736b]">No check-ins yet.</p>}</section>
      <section className="rounded-2xl border border-[#dce4dc] bg-white p-5 xl:col-span-2"><h2 className="text-xl font-black">Billing</h2>{client.invoices.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b border-[#dce4dc] text-[#68736b]"><th className="py-2">Invoice</th><th>Status</th><th>Total</th><th>Paid</th><th>Due</th></tr></thead><tbody>{client.invoices.map((invoice) => <tr key={invoice.id} className="border-b border-[#edf1ed]"><td className="py-3 font-bold">{invoice.number}</td><td>{invoice.status}</td><td>${(invoice.totalCents / 100).toFixed(2)}</td><td>${(invoice.amountPaidCents / 100).toFixed(2)}</td><td>{date(invoice.dueAt)}</td></tr>)}</tbody></table></div> : <p className="mt-2 text-sm text-[#68736b]">No invoices.</p>}</section>
    </div>
  </>;
}
