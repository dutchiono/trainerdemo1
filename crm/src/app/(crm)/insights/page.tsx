import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { canRunInsightSql } from "@/lib/insights-sql";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { canBrowseInsightsData } from "@/lib/insights-data";
import { InsightsDataBrowser } from "@/components/InsightsDataBrowser";
import { ReminderInsights } from "@/components/ReminderInsights";
import { canViewReminderInsights } from "@/lib/reminder-insights";
import { SqlExplorer } from "@/components/SqlExplorer";

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ data?: string | string[]; view?: string | string[]; page?: string | string[] }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const params = await searchParams;
  const programs = await prisma.program.findMany({ where: { organizationId: session.user.organizationId }, include: { assignments: { include: { client: { select: { firstName: true, lastName: true } }, events: true, overrides: true } } }, orderBy: { name: "asc" } });
  const recent = programs.flatMap((program) => program.assignments.flatMap((assignment) => assignment.events.map((event) => ({ ...event, program: program.name, client: `${assignment.client.firstName} ${assignment.client.lastName}` })))).sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0,50);
  const athletes = new Map<string, { name: string; moves: number; swaps: number; overrides: number }>();
  for (const program of programs) for (const assignment of program.assignments) { const item = athletes.get(assignment.clientId) || { name: `${assignment.client.firstName} ${assignment.client.lastName}`, moves: 0, swaps: 0, overrides: 0 }; item.moves += assignment.events.filter((event) => event.type === "DAY_MOVED").length; item.swaps += assignment.events.filter((event) => event.type === "DAYS_SWAPPED").length; item.overrides += assignment.overrides.length; athletes.set(assignment.clientId, item); }
  return <><PageHeader eyebrow="DATA" title="Insights" description="Program usage, athlete changes, and read-only coaching reports."/>
    {canViewReminderInsights(session.user.role) && <ReminderInsights actor={session.user} />}
    {canBrowseInsightsData(session.user.role) && <InsightsDataBrowser actor={session.user} params={params} />}
    <section><h2 className="text-xl font-black">Program usage</h2><div className="mt-3 overflow-x-auto border-y border-field-line"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="text-xs uppercase text-field-muted"><th className="py-2">Program</th><th>Assignments</th><th>Athletes</th><th>Overrides</th><th>Signal</th></tr></thead><tbody>{programs.map((program) => { const unique = new Set(program.assignments.map((item) => item.clientId)).size; const overrides = program.assignments.reduce((total,item) => total + item.overrides.length, 0); return <tr key={program.id} className="border-t border-field-line"><td className="py-2 font-bold">{program.name}</td><td>{program.assignments.length}</td><td>{unique}</td><td>{overrides}</td><td>{program.assignments.length >= 3 ? "Reusable template confirmed" : overrides >= 3 ? "Review for a template variant" : "Collecting data"}</td></tr>; })}</tbody></table></div></section>
    <section className="mt-8"><h2 className="text-xl font-black">Athlete changes</h2><div className="mt-3 overflow-x-auto border-y border-field-line"><table className="w-full text-left text-sm"><thead><tr><th className="py-2">Athlete</th><th>Day moves</th><th>Day swaps</th><th>Program overrides</th></tr></thead><tbody>{[...athletes.values()].map((item) => <tr key={item.name} className="border-t border-field-line"><td className="py-2 font-bold">{item.name}</td><td>{item.moves}</td><td>{item.swaps}</td><td>{item.overrides}</td></tr>)}</tbody></table></div></section>
    <section className="my-8"><h2 className="text-xl font-black">Recent history</h2><div className="mt-3 overflow-x-auto border-y border-field-line"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr><th className="py-2">When</th><th>Athlete</th><th>Program</th><th>Event</th><th>Details</th></tr></thead><tbody>{recent.map((item) => <tr key={item.id} className="border-t border-field-line"><td className="py-2">{item.createdAt.toLocaleString()}</td><td>{item.client}</td><td>{item.program}</td><td>{item.type.replaceAll("_", " ")}</td><td className="max-w-md font-mono text-xs">{item.metadata ? JSON.stringify(item.metadata) : "—"}</td></tr>)}</tbody></table></div></section>
    {canRunInsightSql(session.user.role) && <SqlExplorer workspaceWide={session.user.role !== "TRAINER"} />}
  </>;
}
