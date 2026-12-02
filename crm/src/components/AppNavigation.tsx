"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string };
type NavSection = { label: string; items: NavItem[] };

const staffSections: NavSection[] = [
  { label: "Workspace", items: [{ href: "/dashboard", label: "Dashboard" }] },
  { label: "Coaching", items: [{ href: "/clients", label: "Clients" }, { href: "/workouts", label: "Workout programs" }, { href: "/training-library", label: "Training library" }, { href: "/calendar", label: "Schedule" }, { href: "/onboarding", label: "Onboarding" }, { href: "/check-ins", label: "Check-ins" }] },
  { label: "Business", items: [{ href: "/billing", label: "Billing" }, { href: "/team", label: "Team" }] },
  { label: "System", items: [{ href: "/onboarding/setup", label: "Onboarding setup" }, { href: "/data-sync", label: "Spreadsheet sync" }] },
];
const clientSections: NavSection[] = [{ label: "My coaching", items: [{ href: "/dashboard", label: "Home" }, { href: "/onboarding", label: "Onboarding" }, { href: "/check-ins", label: "My check-ins" }, { href: "/workouts", label: "My workouts" }] }];

function NavigationLinks({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();
  return <nav className="space-y-5">{sections.map((section) => <section key={section.label}><p className="mb-2 px-3 text-xs font-black uppercase tracking-[.16em] text-white/35">{section.label}</p><div className="grid gap-1">{section.items.map((item) => {
    const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
    return <Link key={item.href} href={item.href} className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${active ? "bg-[#c9efad] text-[#132018]" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>{item.label}</Link>;
  })}</div></section>)}</nav>;
}

export function AppNavigation({ isClient, userName, role }: { isClient: boolean; userName: string; role: string }) {
  const sections = isClient ? clientSections : staffSections;
  const brand = <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#c9efad] font-black text-[#132018]">JT</span><div><strong className="block">Trainer CRM</strong><small className="text-white/50">{isClient ? "Athlete workspace" : "Coach workspace"}</small></div></div>;
  return <>
    <header className="bg-[#101914] px-4 py-3 text-white md:hidden"><div className="flex items-center justify-between gap-4">{brand}<details className="relative"><summary className="cursor-pointer list-none rounded-lg border border-white/20 px-3 py-2 font-bold">Menu</summary><div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-white/10 bg-[#101914] p-4 shadow-2xl"><NavigationLinks sections={sections} /></div></details></div></header>
    <aside className="fixed inset-y-0 hidden w-64 flex-col border-r border-white/10 bg-[#101914] px-5 py-5 text-white md:flex"><div className="mb-8">{brand}</div><div className="min-h-0 flex-1 overflow-y-auto"><NavigationLinks sections={sections} /></div><div className="border-t border-white/10 pt-4 text-sm"><strong className="block truncate">{userName}</strong><span className="text-white/50">{role.toLowerCase()}</span></div></aside>
  </>;
}
