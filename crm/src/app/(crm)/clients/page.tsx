import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { markedTestAthleteIds } from "@/lib/test-athlete-roster";
import { PageHeader } from "@/components/PageHeader";
import { ClientForm } from "@/components/ClientForm";
import { parseAssignmentSnapshot } from "@/lib/assignment-snapshot";
import { effectivePillar } from "@/lib/effective-assignments";
import { zonedDateKey } from "@/lib/client-experience";

const clientStatuses = new Set(["LEAD", "ACTIVE", "PAUSED", "INACTIVE"]);

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const query = await searchParams;
  const status = query.status?.toUpperCase();
  const selectedStatus = status && clientStatuses.has(status) ? status as "LEAD" | "ACTIVE" | "PAUSED" | "INACTIVE" : null;
  const testIds = await markedTestAthleteIds(session.user.organizationId);
  const organization = await prisma.organization.findUniqueOrThrow({where:{id:session.user.organizationId},select:{timezone:true}});
  const today = zonedDateKey(new Date(),organization.timezone);
  const clients = await prisma.client.findMany({
    where: { organizationId: session.user.organizationId, ...(selectedStatus ? { status: selectedStatus } : {}), ...(testIds.length ? { id: { notIn: testIds } } : {}) },
    include: {
      assignedTrainer: { select: { name: true } },
      programAssignments: {
        where: { startsOn: {lte:new Date(today+"T23:59:59Z")} },
        include: {
          program: {
            select: {
              id: true,
              name: true,
              durationWeeks: true,
              workoutRevisions: { where: { active: true }, select: { phaseName: true }, take: 1 },
              routines: { select: { items: { where: { type: "NUTRITION" }, select: { title: true, target: true }, orderBy: { sortOrder: "asc" }, take: 3 } } },
            },
          },
          nutritionProgram:{select:{id:true,name:true,durationWeeks:true,routines:{select:{items:{where:{type:"NUTRITION"},select:{title:true,target:true},orderBy:{sortOrder:"asc"},take:3}}}}},
          habitProgram:{select:{durationWeeks:true}},
        },
        orderBy: { startsOn: "desc" },
      },
      subscriptions: { where: { status: { in: ["ACTIVE", "PAST_DUE", "PAUSED"] } }, include: { invoice: { include: { lineItems: { orderBy: { sortOrder: "asc" } } } } }, orderBy: { createdAt: "desc" }, take: 1 },
      invoices: { include: { lineItems: { orderBy: { sortOrder: "asc" } } }, orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { checkIns: true } },
    },
    orderBy: [{ status: "asc" }, { lastName: "asc" }, { firstName: "asc" }],
  });
  const activeRoster = selectedStatus === "ACTIVE";
  return <>
    <PageHeader eyebrow="COACHING" title={activeRoster ? "Active client roster" : selectedStatus ? `${selectedStatus.toLowerCase()} clients` : "Clients"} description={activeRoster ? "The client summary behind the Active Clients dashboard KPI." : "Open a client to manage their program, schedule, check-ins, and billing."} />
    <div className="mb-5 flex flex-wrap gap-2">
      <Link href="/clients" className={`rounded-lg border px-3 py-2 text-sm font-bold ${!selectedStatus ? "border-field-forest bg-field-forest text-white" : "border-field-stone bg-white"}`}>All</Link>
      {(["ACTIVE", "LEAD", "PAUSED", "INACTIVE"] as const).map((item) => <Link key={item} href={`/clients?status=${item}`} className={`rounded-lg border px-3 py-2 text-sm font-bold ${selectedStatus === item ? "border-field-forest bg-field-forest text-white" : "border-field-stone bg-white"}`}>{item[0]}{item.slice(1).toLowerCase()}</Link>)}
    </div>
    {!selectedStatus && <ClientForm />}
    <div className="overflow-x-auto rounded-2xl border border-field-line bg-white">
      <table className="w-full min-w-[1180px] text-left text-sm">
        <thead className="border-b border-field-line bg-field-mist text-xs uppercase tracking-wide text-field-muted"><tr><th className="p-4">Client</th><th>Coach</th><th>Coaching package</th><th>Current workout</th><th>Nutrition</th><th>Billing</th><th>Check-ins</th></tr></thead>
        <tbody>{clients.map((client) => {
          const assignment = effectivePillar(client.programAssignments,"WORKOUT",today);
          const nutritionAssignment = effectivePillar(client.programAssignments,"NUTRITION",today);
          const invoice = client.subscriptions[0]?.invoice || client.invoices[0];
          const packageName = invoice?.lineItems.map((item) => item.description).join(", ") || "Not assigned";
          const nutrition = nutritionAssignment?.nutritionProgram?.routines.flatMap((routine) => routine.items) || [];
          return <tr key={client.id} className="border-b border-field-line align-top last:border-0 hover:bg-field-mist">
            <td className="p-4"><Link href={`/clients/${client.id}`} className="font-black text-field-forest underline decoration-[#BDB2A1] underline-offset-4">{client.firstName} {client.lastName}</Link><small className="mt-1 block text-field-muted">{client.email || client.phone || "No contact supplied"}</small><span className="mt-2 inline-block rounded-full bg-field-line px-2 py-1 text-xs font-bold">{client.status}</span><Link href={`/clients/${client.id}#client-management`} className="mt-2 block text-sm font-bold underline">Manage coach &amp; programs</Link></td>
            <td className="py-4 pr-4 font-semibold">{client.assignedTrainer?.name || "Unassigned"}</td>
            <td className="py-4 pr-4"><strong className="block">{packageName}</strong>{client.subscriptions[0] && <small className="text-field-muted">${(client.subscriptions[0].amountCents / 100).toFixed(2)} / {client.subscriptions[0].interval}</small>}</td>
            <td className="py-4 pr-4">{assignment ? <><Link href={`/clients/${client.id}/programs/${assignment.id}`} className="font-bold text-field-forest underline">{assignment.program.name}</Link><small className="mt-1 block text-field-muted">{assignment.program.workoutRevisions[0]?.phaseName || "Active program"}</small></> : <Link href={`/clients/${client.id}#client-management`} className="font-bold underline">Assign workout</Link>}</td>
            <td className="py-4 pr-4">{nutrition.length ? <ul className="space-y-1">{nutrition.map((item, index) => <li key={`${item.title}-${index}`}><strong>{item.title}</strong>{item.target && <small className="block text-field-muted">{item.target}</small>}</li>)}</ul> : nutritionAssignment ? <Link href={`/clients/${client.id}/programs/${nutritionAssignment.id}`} className="font-bold underline">{parseAssignmentSnapshot(nutritionAssignment.templateSnapshot)?.nutrition?.name || nutritionAssignment.nutritionProgram?.name || "Nutrition plan"}</Link> : <Link href={`/clients/${client.id}#client-management`} className="font-bold underline">Assign nutrition</Link>}</td>
            <td className="py-4 pr-4">{invoice ? <><strong className="block">{invoice.status}</strong><small className="text-field-muted">${(invoice.totalCents / 100).toFixed(2)} total · ${(invoice.amountPaidCents / 100).toFixed(2)} paid</small></> : <span className="text-field-muted">No invoices</span>}</td>
            <td className="py-4 pr-4"><strong>{client._count.checkIns}</strong></td>
          </tr>;
        })}</tbody>
      </table>
      {!clients.length && <p className="p-6 text-sm text-field-muted">No clients match this roster.</p>}
    </div>
  </>;
}
