"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type ClientTheme = "light" | "dark";

const THEME_STORAGE_KEY = "trainer-client-theme";
const themeListeners = new Set<() => void>();

function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getThemeSnapshot(): ClientTheme {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): ClientTheme {
  return "light";
}

function setStoredTheme(next: ClientTheme) {
  window.localStorage.setItem(THEME_STORAGE_KEY, next);
  for (const listener of themeListeners) listener();
}

const ClientThemeContext = createContext<{ theme: ClientTheme; toggleTheme: () => void }>({
  theme: "light",
  toggleTheme: () => {},
});

export function useClientTheme() {
  return useContext(ClientThemeContext);
}

const navItems = [
  {
    href: "/dashboard",
    label: "Today",
    match: (path: string) => path === "/dashboard",
    icon: (active: boolean) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" className="size-[22px]">
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M8 9h2" />
        <path d="M13 9h3" />
        <path d="M8 13h2" />
        <path d="M13 13h3" />
        <path d="M8 17h2" />
        <path d="M13 17h3" />
      </svg>
    ),
  },
  {
    href: "/coaching",
    label: "Coaching",
    match: (path: string) => path.startsWith("/coaching") || path.startsWith("/workouts") || path.startsWith("/roadmap"),
    icon: (active: boolean) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" className="size-[22px]">
        <path d="M6.5 6.5 17.5 17.5" />
        <path d="m21 21-1-1" />
        <path d="m3 3 1 1" />
        <path d="m18 22 4-4" />
        <path d="m2 6 4-4" />
        <path d="m3 10 7-7" />
        <path d="m14 21 7-7" />
      </svg>
    ),
  },
  {
    href: "/check-ins",
    label: "Check-in",
    match: (path: string) => path.startsWith("/check-ins"),
    icon: (active: boolean) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" className="size-[22px]">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 10h8" />
        <path d="M8 14h5" />
      </svg>
    ),
  },
  {
    href: "/profile",
    label: "You",
    match: (path: string) => path.startsWith("/profile"),
    icon: (active: boolean) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" className="size-[22px]">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="9.5" r="2.75" />
        <path d="M6.8 18.2a5.8 5.8 0 0 1 10.4 0" />
      </svg>
    ),
  },
];

export function ThemeToggleButton({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useClientTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className={`inline-flex items-center justify-center gap-2 rounded-full border border-[var(--c-border)] bg-[var(--c-surface)] text-[var(--c-ink)] transition hover:border-[var(--c-accent)] ${compact ? "size-9" : "px-3.5 py-2 text-xs font-bold"}`}
    >
      {theme === "dark" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      )}
      {!compact && <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}

export function ClientAppShell({
  children,
  isPreview,
  athleteName,
  testPreview = false,
}: {
  children: ReactNode;
  isPreview: boolean;
  athleteName: string;
  testPreview?: boolean;
}) {
  const pathname = usePathname();
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);

  const [closingTest, setClosingTest] = useState(false);
  const [closeError, setCloseError] = useState("");

  async function exitTestView() {
    if (closingTest) return;
    setCloseError("");
    setClosingTest(true);
    try {
      const response = await fetch("/api/test-athletes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "close" }),
      });
      const result = await response.json();
      if (!response.ok || result.href !== "/test-accounts") throw new Error("Could not exit the test view.");
      window.location.assign("/test-accounts");
    } catch {
      setCloseError("Could not exit the test view. Try again.");
      setClosingTest(false);
    }
  }

  function toggleTheme() {
    setStoredTheme(theme === "dark" ? "light" : "dark");
  }

  // Hide bottom nav only during full-screen active workout logging (/workouts/[id]/log or ?active=1 handled inline)
  const hideBottomNav = pathname.startsWith("/workouts/") && pathname.endsWith("/log");

  return (
    <ClientThemeContext.Provider value={{ theme, toggleTheme }}>
      <div
        data-client-theme={theme}
        className="client-shell min-h-screen transition-colors duration-200"
      >
        {(isPreview || testPreview) && (
          <div className="sticky top-0 z-40 border-b border-[var(--c-border)] bg-[var(--c-surface)]/95 px-4 py-2 text-xs backdrop-blur">
            <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-2 shrink-0 rounded-full bg-[var(--c-accent)]" />
                <span className="truncate font-semibold text-[var(--c-muted)]">
                  {testPreview ? "Test view (read-only)" : "Client preview"} · <strong className="text-[var(--c-ink)]">{athleteName}</strong>
                </span>
              </div>
              {testPreview
                ? <button type="button" onClick={() => void exitTestView()} disabled={closingTest} className="min-h-10 shrink-0 rounded-full bg-[var(--c-accent-soft)] px-3 py-1 font-bold text-[var(--c-accent-text)] transition hover:opacity-85 disabled:opacity-50">{closingTest ? "Exiting…" : "Exit test view"}</button>
                : <form action="/api/view-mode/trainer">
                    <button className="shrink-0 rounded-full bg-[var(--c-accent-soft)] px-3 py-1 font-bold text-[var(--c-accent-text)] transition hover:opacity-85">Trainer view</button>
                  </form>}
            </div>
            {closeError && <p role="alert" className="mx-auto mt-2 max-w-lg text-[var(--c-miss-ink)]">{closeError}</p>}
          </div>
        )}

        <main className={`mx-auto w-full max-w-lg px-4 pt-5 ${hideBottomNav ? "pb-8" : "pb-28"}`}>
          <div key={pathname} className="client-page-enter">
            {children}
          </div>
        </main>

        {!hideBottomNav && (
          <nav
            aria-label="Athlete navigation"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <div className="glass-pill pointer-events-auto mx-auto grid max-w-sm grid-cols-4 rounded-full p-1.5">
              {navItems.map((item) => {
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10.5px] font-semibold tracking-wide transition ${
                      active
                        ? "bg-[var(--c-accent)] text-[var(--c-accent-on)] shadow-[0_8px_24px_rgba(24,91,71,0.22)]"
                        : "text-[var(--c-muted)] hover:text-[var(--c-ink)]"
                    }`}
                  >
                    {item.icon(active)}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </ClientThemeContext.Provider>
  );
}
