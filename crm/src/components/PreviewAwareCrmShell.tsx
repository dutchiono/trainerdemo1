"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppNavigation } from "@/components/AppNavigation";
import { WorkspaceGuide } from "@/components/WorkspaceGuide";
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
  "/test-accounts",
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
  guideAccountId,
  canManageTestAccounts,
  testPreview,
}: {
  children: ReactNode;
  isClient: boolean;
  clientView: boolean;
  athleteName: string;
  userName: string;
  role: string;
  alertCount: number;
  guideAccountId: string;
  canManageTestAccounts: boolean;
  testPreview: boolean;
}) {
  const pathname = usePathname();
  const guideInline = pathname === "/onboarding";
  const profileGuide = pathname === "/profile";
  const showClientShell = isClient || (clientView && !isTrainerOnlyRoute(pathname));

  if (showClientShell) {
    return (
      <ClientAppShell isPreview={!isClient} athleteName={athleteName} testPreview={testPreview}>
        {!profileGuide && <div className={guideInline ? "mb-3 flex justify-end" : "contents"}>
          <WorkspaceGuide key={`athlete:${guideAccountId}`} mode="athlete" accountId={guideAccountId} autoStart={isClient} inline={guideInline} />
        </div>}
        <div className={guideInline ? "trainer-athlete-onboarding" : "contents"}>{children}</div>
        {profileGuide && <div className="mt-5 flex justify-end"><WorkspaceGuide mode="athlete" accountId={guideAccountId} autoStart={false} inline /></div>}
      </ClientAppShell>
    );
  }

  return (
    <div className="trainer-shell min-h-screen">
      <AppNavigation
        isClient={false}
        userName={userName}
        role={role}
        alertCount={alertCount}
        canManageTestAccounts={canManageTestAccounts}
      />
      <main className="min-w-0 px-4 py-6 md:ml-64 md:px-8 md:py-8 xl:px-10">
        <ViewModeSwitch clientView={false} />
        <div className={guideInline ? "mb-3 flex justify-end" : "contents"}>
          <WorkspaceGuide key={`coach:${guideAccountId}`} mode="coach" accountId={guideAccountId} inline={guideInline} />
        </div>
        {children}
      </main>
    </div>
  );
}
