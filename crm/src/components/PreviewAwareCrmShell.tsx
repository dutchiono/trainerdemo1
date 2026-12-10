"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppNavigation } from "@/components/AppNavigation";
import { ViewModeSwitch } from "@/components/ViewModeSwitch";
import { ClientAppShell } from "@/components/client/ClientAppShell";

const trainerOnlyPrefixes = [
  "/billing",
  "/builder",
  "/calendar",
  "/client-editor",
  "/clients",
  "/data-sync",
  "/habits",
  "/insights",
  "/launch-checklist",
  "/nutrition",
  "/onboarding/setup",
  "/programs",
  "/team",
  "/training-library",
  "/workouts/programs",
];

function isTrainerOnlyRoute(pathname: string) {
  return trainerOnlyPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function PreviewAwareCrmShell({
  children,
  isClient,
  clientView,
  athleteName,
  userName,
  role,
  alertCount,
}: {
  children: ReactNode;
  isClient: boolean;
  clientView: boolean;
  athleteName: string;
  userName: string;
  role: string;
  alertCount: number;
}) {
  const pathname = usePathname();
  const showClientShell = isClient || (clientView && !isTrainerOnlyRoute(pathname));

  if (showClientShell) {
    return (
      <ClientAppShell isPreview={!isClient} athleteName={athleteName}>
        {children}
      </ClientAppShell>
    );
  }

  return (
    <div className="min-h-screen bg-[#EEF0EA] text-[#2A2926]">
      <AppNavigation
        isClient={false}
        userName={userName}
        role={role}
        alertCount={alertCount}
      />
      <main className="min-w-0 px-4 py-6 md:ml-64 md:px-8 md:py-8 xl:px-10">
        <ViewModeSwitch clientView={false} />
        {children}
      </main>
    </div>
  );
}
