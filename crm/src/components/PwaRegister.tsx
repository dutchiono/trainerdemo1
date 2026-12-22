"use client";

import { useEffect, useSyncExternalStore, useState } from "react";
import { feedback } from "@/lib/tactile";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallState = "checking" | "installed" | "apple" | "browser" | "available";
let installPrompt: InstallEvent | null = null;
let installedInSession = false;
const installListeners = new Set<() => void>();
function notifyInstall() { for (const listener of installListeners) listener(); }
function installState(): InstallState {
  if (installedInSession || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true) return "installed";
  if (installPrompt) return "available";
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "apple";
  return "browser";
}
function subscribeInstall(listener: () => void) {
  installListeners.add(listener);
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", listener);
  window.addEventListener("focus", listener);
  return () => { installListeners.delete(listener); media.removeEventListener("change", listener); window.removeEventListener("focus", listener); };
}
export function PwaInstallControl() {
  const state = useSyncExternalStore(subscribeInstall, installState, (): InstallState => "checking");
  const [message, setMessage] = useState("");
  async function install() {
    const event = installPrompt;
    if (!event) return;
    installPrompt = null;
    try {
      await event.prompt();
      const result = await event.userChoice;
      setMessage(result.outcome === "accepted" ? "Install requested. Look for DeLoCo on your Home Screen." : "Install dismissed. You can also use your browser menu.");
    } catch { setMessage("Use your browser menu to install DeLoCo."); }
    finally { notifyInstall(); }
  }
  return (
    <section aria-label="Install app" className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4">
      <h2 className="text-sm font-bold text-[var(--c-ink)]">Install app</h2>
      <p className="mt-1 text-xs leading-relaxed text-[var(--c-muted)]">{state === "installed" ? "DeLoCo is installed on this device." : state === "apple" ? "In Safari, tap Share, then Add to Home Screen. Open DeLoCo from your Home Screen to enable notifications." : state === "checking" ? "Checking installation…" : "On Android, install DeLoCo from Chrome’s menu (⋮ → Install app or Add to Home screen). You can enable notifications even before installing."}</p>
      {state === "available" && <button type="button" onClick={() => void install()} className="mt-3 min-h-11 rounded-full bg-[var(--c-accent)] px-4 py-2 text-xs font-bold text-[var(--c-accent-on)]">Install DeLoCo</button>}
      {message && <p role="status" className="mt-2 text-xs text-[var(--c-muted)]">{message}</p>}
    </section>
  );
}
/** Registers the service worker and adds a global light tap sound/haptic to buttons and links. */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    function onPointer(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      const el = target?.closest("button, a, [role='button'], summary");
      if (!el || (el as HTMLButtonElement).disabled) return;
      if (el.hasAttribute("data-no-tactile")) return;
      feedback("tap");
    }

    function onInstallPrompt(event: Event) {
      event.preventDefault();
      installPrompt = event as InstallEvent;
      notifyInstall();
    }
    function onInstalled() { installPrompt = null; installedInSession = true; notifyInstall(); }
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    document.addEventListener("pointerdown", onPointer, { passive: true });
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  return null;
}
