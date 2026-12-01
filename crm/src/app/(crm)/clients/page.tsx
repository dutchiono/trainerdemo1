import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ClientForm } from "@/components/ClientForm";
import Link from "next/link";

export default async function ClientsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const clients = await prisma.client.findMany({ where: { organizationId: session.user.organizationId }, include: { assignedTrainer: { select: { name: true } }, _count: { select: { programAssignments: true, checkIns: true, invoices: true } } }, orderBy: [{ status: "asc" }, { lastName: "asc" }] });
  return <><PageHeader eyebrow="COACHING" title="Clients" description="Open a client to manage their program, schedule, check-ins, and billing." /><ClientForm /><div className="overflow-x-auto rounded-2xl border border-[#dce4dc] bg-white"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase tracking-wide text-[#69736b]"><tr><th className="p-4">Client</th><th>Trainer</th><th>Status</th><th>Programs</th><th>Check-ins</th><th>Invoices</th></tr></thead><tbody>{clients.map((client) => <tr key={client.id} className="border-b border-[#edf1ed] last:border-0 hover:bg-[#f7faf7]"><td className="p-4"><Link href={`/clients/${client.id}`} className="font-black text-[#31551f] underline decoration-[#b8d5a4] underline-offset-4">{client.firstName} {client.lastName}</Link><small className="block text-[#748078]">{client.email || client.phone || "No contact supplied"}</small></td><td>{client.assignedTrainer?.name || "Unassigned"}</td><td>{client.status}</td><td>{client._count.programAssignments}</td><td>{client._count.checkIns}</td><td>{client._count.invoices}</td></tr>)}</tbody></table>{clients.length === 0 && <p className="p-6 text-sm text-[#6b756d]">No clients yet.</p>}</div></>;
}
