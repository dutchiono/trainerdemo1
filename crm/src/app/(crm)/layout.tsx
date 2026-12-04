import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { AppNavigation } from "@/components/AppNavigation";
import { ViewModeSwitch } from "@/components/ViewModeSwitch";
import { ClientAppShell } from "@/components/client/ClientAppShell";
import { getViewMode } from "@/lib/view-mode";
import { prisma } from "@/lib/prisma";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const isClient = session.user.role === "CLIENT";
  const view = await getViewMode(session.user.role);
  const clientExperience = isClient || view.clientView;

  if (clientExperience) {
    const athlete = await prisma.client.findFirst({
      where: {
        organizationId: session.user.organizationId,
        ...(isClient ? { userId: session.user.id } : { id: view.previewClientId || "" }),
      },
      select: { firstName: true, lastName: true },
    });
    const athleteName = athlete ? `${athlete.firstName} ${athlete.lastName}` : session.user.name || "Athlete";
    return (
      <ClientAppShell isPreview={!isClient} athleteName={athleteName}>
        {children}
      </ClientAppShell>
    );
  }

  const alertCount = await prisma.coachAlert.count({
    where: { organizationId: session.user.organizationId, status: "UNREAD" },
  });

  return (
    <div className="min-h-screen bg-[#EEF0EA] text-[#2A2926]">
      <AppNavigation isClient={false} userName={session.user.name || "Coach"} role={session.user.role} alertCount={alertCount} />
      <main className="min-w-0 px-4 py-6 md:ml-64 md:px-8 md:py-8 xl:px-10">
        <ViewModeSwitch clientView={false} />
        {children}
      </main>
    </div>
  );
}
