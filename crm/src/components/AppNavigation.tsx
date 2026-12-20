"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { BrandWordmark } from "@/components/BrandLogo";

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
  nutrition: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M12 22c4-4 7-8 7-13a7 7 0 0 0-14 0c0 5 3 9 7 13Z" />
      <path d="M8 10c3 0 5-2 6-5" />
      <path d="M9 14c2-1 4-1 6 0" />
    </svg>
  ),
  habits: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={ic}>
      <path d="M12 3v18" />
      <path d="M5 8h14" />
      <path d="M5 16h14" />
      <circle cx="12" cy="8" r="3" />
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
    items: [{ href: "/dashboard", label: "Dashboard", exact: true, icon: icons.dashboard }, { href: "/insights", label: "Insights", icon: icons.sync }],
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
      { href: "/client-editor", label: "Client programs", icon: icons.clients },
      { href: "/programs", label: "Workout templates", icon: icons.workouts },
      { href: "/nutrition", label: "Nutrition templates", icon: icons.nutrition },
      { href: "/habits", label: "Habit templates", icon: icons.habits },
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
      { href: "/launch-checklist", label: "Launch checklist", icon: icons.checkIns },
      { href: "/builder", label: "Builder dashboard", icon: icons.setup },
      { href: "/access-directory", label: "Access directory", icon: icons.sync },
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

function NavigationLinks({ sections, alertCount = 0, onNavigate }: { sections: NavSection[]; alertCount?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-5">
      {sections.map((section) => (
        <section key={section.label}>
          <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[.16em] text-field-stone">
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
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-field-moss text-field-forest"
                      : "text-field-mist/75 hover:bg-field-moss/10 hover:text-field-mist"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.href === "/dashboard" && alertCount > 0 && (
                    <span className="ml-auto rounded-full bg-field-stone px-2 py-0.5 text-[10px] font-bold text-field-forest">
                      {alertCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}

export function AppNavigation({
  isClient,
  userName,
  role,
  alertCount = 0,
  canManageTestAccounts = false,
}: {
  isClient: boolean;
  userName: string;
  role: string;
  alertCount?: number;
  canManageTestAccounts?: boolean;
}) {
  const sections = isClient ? clientSections : canManageTestAccounts
    ? staffSections.map((section) => section.label === "System"
      ? { ...section, items: [...section.items, { href: "/test-accounts", label: "Test accounts", icon: icons.clients }] }
      : section)
    : staffSections;
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const brand = <BrandWordmark variant="on-dark" subtitle="@delo_lifts" size={38} />;

  return (
    <>
      <header className="border-b border-field-stone/25 bg-field-forest px-4 py-3 text-field-mist md:hidden">
        <div className="flex items-center justify-between gap-4">
          {brand}
          <details ref={mobileMenu} className="relative">
            <summary className="cursor-pointer list-none rounded-lg border border-field-stone/30 px-3 py-2 text-sm font-bold text-field-mist">
              Menu
            </summary>
            <div className="absolute right-0 z-50 mt-2 max-h-[calc(100dvh-5.5rem)] w-[min(18rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-xl border border-field-stone/25 bg-field-forest p-4 shadow-2xl">
              <NavigationLinks sections={sections} alertCount={alertCount} onNavigate={() => { if (mobileMenu.current) mobileMenu.current.open = false; }} />
              <button type="button" onClick={() => void signOut({ callbackUrl: "/" })} className="mt-4 text-sm font-semibold text-field-mist underline">Sign out</button>
            </div>
          </details>
        </div>
      </header>
      <aside className="fixed inset-y-0 hidden w-64 flex-col border-r border-field-stone/25 bg-field-forest px-5 py-5 text-field-mist md:flex">
        <div className="mb-7">{brand}</div>
        <div className="trainer-nav-scroll min-h-0 flex-1 overflow-y-auto">
          <NavigationLinks sections={sections} alertCount={alertCount} />
        </div>
        <div className="border-t border-field-stone/20 pt-4 text-sm">
          <strong className="block truncate text-field-mist">{userName}</strong>
          <span className="text-field-stone">{role.toLowerCase()}</span>
          <button type="button" onClick={() => void signOut({ callbackUrl: "/" })} className="mt-3 block text-xs font-semibold text-field-mist underline">Sign out</button>
        </div>
      </aside>
    </>
  );
}
