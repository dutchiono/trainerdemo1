import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { PreviewAwareCrmShell } from "@/components/PreviewAwareCrmShell";
import { getViewMode } from "@/lib/view-mode";
import { mayManageTestAthletes } from "@/lib/test-athlete-access";
import { prisma } from "@/lib/prisma";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const isClient = session.user.role === "CLIENT";
  const view = await getViewMode(session.user.role);
  const [athlete, alertCount] = await Promise.all([
    isClient || view.clientView
      ? prisma.client.findFirst({
      where: {
        organizationId: session.user.organizationId,
        ...(isClient ? { userId: session.user.id } : { id: view.previewClientId || "" }),
      },
      select: { firstName: true, lastName: true },
      })
      : null,
    isClient
      ? 0
      : prisma.coachAlert.count({
          where: { organizationId: session.user.organizationId, status: "UNREAD" },
        }),
  ]);
  const athleteName = athlete
    ? `${athlete.firstName} ${athlete.lastName}`
    : session.user.name || "Athlete";

  return (
    <PreviewAwareCrmShell
      isClient={isClient}
      clientView={view.clientView}
      athleteName={athleteName}
      userName={session.user.name || "Coach"}
      role={session.user.role}
      guideAccountId={session.user.id}
      canManageTestAccounts={await mayManageTestAthletes(session.user)}
      testPreview={view.testPreview === true}
      alertCount={alertCount}
    >
      {children}
    </PreviewAwareCrmShell>
  );
}
