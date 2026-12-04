"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type NavItem = { href: string; label: string; exact?: boolean; icon: ReactNode };
type NavSection = { label: string; items: NavItem[] };

const ic = "size-4 shrink-0 opacity-80";

const icons = {
  dashboard: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  clients: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  calendar: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
    </svg>
  ),
  checkIns: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  ),
  workouts: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M6.5 6.5 17.5 17.5" />
      <path d="m21 21-1-1" />
      <path d="m3 3 1 1" />
      <path d="m18 22 4-4" />
      <path d="m2 6 4-4" />
      <path d="m3 10 7-7" />
      <path d="m14 21 7-7" />
    </svg>
  ),
  library: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </svg>
  ),
  billing: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  ),
  team: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </svg>
  ),
  onboarding: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 15l2 2 4-4" />
    </svg>
  ),
  setup: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  ),
  sync: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  ),
};

const staffSections: NavSection[] = [
  {
    label: "Workspace",
    items: [{ href: "/dashboard", label: "Dashboard", exact: true, icon: icons.dashboard }],
  },
  {
    label: "Coaching",
    items: [
      { href: "/clients", label: "Clients", icon: icons.clients },
      { href: "/calendar", label: "Schedule", icon: icons.calendar },
      { href: "/check-ins", label: "Check-ins", icon: icons.checkIns },
    ],
  },
  {
    label: "Programming",
    items: [
      { href: "/workouts", label: "Workout programs", icon: icons.workouts },
      { href: "/training-library", label: "Training library", icon: icons.library },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/billing", label: "Billing", icon: icons.billing },
      { href: "/team", label: "Team", icon: icons.team },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/onboarding", label: "Onboarding", exact: true, icon: icons.onboarding },
      { href: "/onboarding/setup", label: "Onboarding setup", icon: icons.setup },
      { href: "/data-sync", label: "Spreadsheet sync", icon: icons.sync },
    ],
  },
];

const clientSections: NavSection[] = [
  {
    label: "My coaching",
    items: [
      { href: "/dashboard", label: "Home", exact: true, icon: icons.dashboard },
      { href: "/onboarding", label: "Onboarding", exact: true, icon: icons.onboarding },
      { href: "/check-ins", label: "My check-ins", icon: icons.checkIns },
      { href: "/workouts", label: "My workouts", icon: icons.workouts },
    ],
  },
];

function NavigationLinks({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-5">
      {sections.map((section) => (
        <section key={section.label}>
          <p className="mb-1.5 px-3 text-[11px] font-black uppercase tracking-[.16em] text-white/35">
            {section.label}
          </p>
          <div className="grid gap-1">
            {section.items.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-[#c9efad] text-[#132018]"
                      : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}

export function AppNavigation({ isClient, userName, role }: { isClient: boolean; userName: string; role: string }) {
  const sections = isClient ? clientSections : staffSections;
  const brand = (
    <div className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl bg-[#c9efad] font-black text-[#132018]">JT</span>
      <div>
        <strong className="block">Trainer CRM</strong>
        <small className="text-white/50">{isClient ? "Athlete workspace" : "Coach workspace"}</small>
      </div>
    </div>
  );

  return (
    <>
      <header className="bg-[#101914] px-4 py-3 text-white md:hidden">
        <div className="flex items-center justify-between gap-4">
          {brand}
          <details className="relative">
            <summary className="cursor-pointer list-none rounded-lg border border-white/20 px-3 py-2 font-bold">
              Menu
            </summary>
            <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-white/10 bg-[#101914] p-4 shadow-2xl">
              <NavigationLinks sections={sections} />
            </div>
          </details>
        </div>
      </header>
      <aside className="fixed inset-y-0 hidden w-64 flex-col border-r border-white/10 bg-[#101914] px-5 py-5 text-white md:flex">
        <div className="mb-7">{brand}</div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavigationLinks sections={sections} />
        </div>
        <div className="border-t border-white/10 pt-4 text-sm">
          <strong className="block truncate">{userName}</strong>
          <span className="text-white/50">{role.toLowerCase()}</span>
        </div>
      </aside>
    </>
  );
}
