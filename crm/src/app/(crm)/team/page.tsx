import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { TeamForm } from "@/components/TeamForm";

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const query = await searchParams;
  const activeOnly = query.status === "active";
  const team = await prisma.user.findMany({ where: { organizationId: session.user.organizationId, role: { in: ["OWNER", "ADMIN", "TRAINER", "ASSISTANT"] }, ...(activeOnly ? { isActive: true } : {}) }, include: { _count: { select: { assignedClients: true, trainerEvents: true } } }, orderBy: { name: "asc" } });
  return <><PageHeader eyebrow="STAFF" title={activeOnly ? "Active team roster" : "Team"} description={activeOnly ? "The staff records behind the Team Members dashboard KPI." : "Accounts, roles, assigned clients and scheduled work."} />{!activeOnly && ["OWNER", "ADMIN"].includes(session.user.role) && <TeamForm />}<div className="overflow-x-auto rounded-2xl border border-field-line bg-white"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-field-line bg-field-mist text-xs uppercase text-field-muted"><tr><th className="p-4">Name</th><th>Email</th><th>Role</th><th>Clients</th><th>Events</th><th>Status</th></tr></thead><tbody>{team.map((member) => <tr key={member.id} className="border-b border-field-line last:border-0"><td className="p-4 font-bold">{member.name}</td><td>{member.email}</td><td>{member.role}</td><td>{member._count.assignedClients}</td><td>{member._count.trainerEvents}</td><td>{member.isActive ? "Active" : "Inactive"}</td></tr>)}</tbody></table></div></>;
}
