import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { LaunchChecklist } from "@/components/LaunchChecklist";
import { PageHeader } from "@/components/PageHeader";
import { authOptions } from "@/lib/auth";
import { launchChecklist } from "@/lib/launch-checklist";
import { prisma } from "@/lib/prisma";
import { getStripeStatus } from "@/lib/stripe";

export default async function LaunchChecklistPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const organizationId = session.user.organizationId;
  const [saved, services, onboarding, sources, exercises, archives, demoUsers, owner] = await Promise.all([
    prisma.launchChecklistItem.findMany({ where: { organizationId } }),
    prisma.service.count({ where: { organizationId, active: true } }),
    prisma.onboardingTemplate.findUnique({ where: { organizationId }, select: { updatedAt: true } }),
    prisma.externalDataSource.findMany({ where: { organizationId }, select: { status: true, sourceRole: true, lastSyncedAt: true } }),
    prisma.exerciseLibraryEntry.count({ where: { organizationId, active: true } }),
    prisma.spreadsheetArchive.count({ where: { source: { organizationId } } }),
    prisma.user.count({ where: { organizationId, OR: [{ email: { contains: "demo" } }, { email: { endsWith: ".test" } }] } }),
    prisma.user.findFirst({ where: { organizationId, role: "OWNER", isActive: true }, select: { email: true } }),
  ]);
  const savedByKey = new Map(saved.map((item) => [item.key, item]));
  const stripe = getStripeStatus();
  const appHost = (() => { try { return new URL(process.env.APP_URL || "").hostname; } catch { return ""; } })();
  const customDomain = Boolean(appHost && appHost !== "jontrainer.miono.live");
  const sourceReady = sources.some((source) => source.status === "IN_SYNC");
  const liveChecks = [
    { label: "Custom domain", status: customDomain ? "READY" : "ACTION", detail: customDomain ? appHost : "Still using jontrainer.miono.live; Jon needs to choose and buy the permanent domain.", href: "#domain" },
    { label: "Stripe live mode", status: stripe.mode === "live" && stripe.webhookConfigured ? "READY" : stripe.configured ? "ACTION" : "BLOCKED", detail: stripe.mode === "live" ? `${services} active services; webhook ${stripe.webhookConfigured ? "configured" : "missing"}.` : `Stripe is ${stripe.mode === "test" ? "still in test mode" : "not configured"}; ${services} active services.`, href: "/billing" },
    { label: "Onboarding template", status: onboarding ? "READY" : "BLOCKED", detail: onboarding ? `Saved ${onboarding.updatedAt.toLocaleDateString("en-US")}. Jon still needs to approve the words manually.` : "No onboarding template is saved.", href: "/onboarding/setup" },
    { label: "Spreadsheet sync", status: sourceReady && archives > 0 ? "READY" : sources.length ? "ACTION" : "BLOCKED", detail: `${sources.length} source${sources.length === 1 ? "" : "s"}; ${sources.filter((source) => source.status === "IN_SYNC").length} in sync; ${archives} archive${archives === 1 ? "" : "s"}.`, href: "/data-sync" },
    { label: "Exercise library", status: exercises > 0 ? "READY" : "BLOCKED", detail: `${exercises} active exercises available to programs.`, href: "/training-library" },
    { label: "Production accounts", status: owner?.email && !/demo|example\.test/i.test(owner.email) && demoUsers === 0 ? "READY" : "ACTION", detail: `Owner: ${owner?.email || "missing"}; ${demoUsers} demo/test account${demoUsers === 1 ? "" : "s"} remain.`, href: "/team" },
  ] as const;
  return <><PageHeader eyebrow="SYSTEM" title="Launch checklist" description="Everything Jon and Miono must finish before the first real client launch." /><LaunchChecklist initialItems={launchChecklist.map((item) => { const record = savedByKey.get(item.key); return { ...item, checked: record?.checked || false, notes: record?.notes || "", owner: record?.owner || item.owner }; })} liveChecks={[...liveChecks]} /></>;
}
