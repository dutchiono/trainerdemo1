import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { AppNavigation } from "@/components/AppNavigation";
import { ViewModeSwitch } from "@/components/ViewModeSwitch";
import { getViewMode } from "@/lib/view-mode";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const isClient = session.user.role === "CLIENT";
  const view = await getViewMode(session.user.role);
  const clientExperience = isClient || view.clientView;
  return <div className="min-h-screen bg-[#f5f7f5]"><AppNavigation isClient={clientExperience} userName={session.user.name || "Coach"} role={clientExperience && !isClient ? "CLIENT PREVIEW" : session.user.role} /><main className="min-w-0 px-4 py-6 md:ml-64 md:px-8 md:py-8 xl:px-10">{!isClient && <ViewModeSwitch clientView={view.clientView} />}{children}</main></div>;
}
