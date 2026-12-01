import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { ProgramForm } from "@/components/ProgramForm";

export default async function ProgramsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const programs = await prisma.program.findMany({ where: { organizationId: session.user.organizationId }, include: { _count: { select: { assignments: true, routines: true } } }, orderBy: { createdAt: "desc" } });
  return <><PageHeader eyebrow="COACHING" title="Programs" description="Reusable plans and routines assigned to clients." /><ProgramForm /><section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{programs.map((program) => <article key={program.id} className="rounded-2xl border border-[#dce4dc] bg-white p-5"><div className="flex justify-between gap-3"><h2 className="font-black">{program.name}</h2><span className="text-xs font-bold text-[#5b8c3a]">{program.status}</span></div><p className="my-3 text-sm text-[#6b756d]">{program.description || "No description"}</p><div className="flex gap-4 text-sm"><span>{program.durationWeeks || "—"} weeks</span><span>{program._count.routines} routines</span><span>{program._count.assignments} clients</span></div></article>)}</section>{!programs.length && <p className="text-sm text-[#6b756d]">No programs yet.</p>}</>;
}
