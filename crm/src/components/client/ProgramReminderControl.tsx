"use client";

import { useEffect, useState } from "react";

const API = "/api/client/reminders";
type State =
  | { kind: "loading" | "hidden" | "install" | "blocked" | "retry" }
  | { kind: "ready"; registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer>; subscription: PushSubscription | null; enabled: boolean; blocked: boolean };

async function deviceEnabled(endpoint: string, signal: AbortSignal) {
  const response = await fetch(API + "/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
    signal,
  });
  if (!response.ok) throw new Error("Reminder status unavailable");
  return (await response.json()).enabled === true;
}

function decodeApplicationKey(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const bytes = atob(base64);
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
}

function needsAppleHomeScreen() {
  const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(display-mode: standalone)").matches;
  return appleMobile && !standalone;
}

async function inspectDevice(signal: AbortSignal): Promise<State> {
  const response = await fetch(API, { cache: "no-store", signal });
  if (!response.ok) return { kind: "hidden" };
  const { available, publicKey } = await response.json();
  if (available !== true || typeof publicKey !== "string" || !publicKey) return { kind: "hidden" };
  if (needsAppleHomeScreen()) return { kind: "install" };
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { kind: "hidden" };
  }
  // Reuse the existing root worker. This also prepares first-click subscription before
  // the user gesture expires, rather than registering another worker from the button.
  const registration = await navigator.serviceWorker.register("/sw.js");
  const ready = registration.active ? registration : await navigator.serviceWorker.ready;
  const existing = await ready.pushManager.getSubscription();
  const enabled = existing ? await deviceEnabled(existing.endpoint, signal) : false;
  if (!enabled && Notification.permission === "denied") return { kind: "blocked" };
  return { kind: "ready", registration: ready, key: decodeApplicationKey(publicKey), subscription: existing, enabled, blocked: Notification.permission === "denied" };
}

export function ProgramReminderControl() {
  const [device, setDevice] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (busy) return;
    let controller: AbortController | undefined;

    function reload() {
      controller?.abort();
      const check = new AbortController();
      controller = check;
      void inspectDevice(check.signal).then(
        (state) => { if (!check.signal.aborted) setDevice(state); },
        () => { if (!check.signal.aborted) setDevice({ kind: "retry" }); },
      );
    }

    function whenVisible() {
      if (document.visibilityState === "visible") reload();
    }

    reload();
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      controller?.abort();
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [revision, busy]);

  async function toggle() {
    if (device.kind !== "ready" || busy) return;
    setBusy(true);
    setError("");
    try {
      if (device.enabled) {
        const existing = device.subscription;
        if (existing) {
          const response = await fetch(API, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: existing.endpoint }),
          });
          if (!response.ok) throw new Error("Could not stop reminders");
          // Server has stopped sending even if the browser cannot unregister immediately.
          await existing.unsubscribe().catch(() => false);
        }
        setDevice({ ...device, subscription: null, enabled: false });
      } else {
        const manager = device.registration.pushManager;
        const existing = device.subscription;
        const subscribe = () => manager.subscribe({ applicationServerKey: device.key, userVisibleOnly: true });
        const save = (subscription: PushSubscription) => fetch(API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: subscription.toJSON(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        });
        // Subscribe directly in the tap, before any await, so iOS can prompt.
        let subscription = existing ?? await subscribe();
        let response = await save(subscription);
        // A shared device must not transfer a subscription between accounts.
        // Reconnect with a fresh subscription, and only during explicit opt-in.
        if (response.status === 409 && existing && (await response.json()).code === "device_reconnect") {
          if (!await existing.unsubscribe()) throw new Error("Could not reconnect this device");
          subscription = await subscribe();
          response = await save(subscription);
        }
        if (!response.ok) throw new Error("Could not enable reminders");
        setDevice({ ...device, subscription, enabled: true });
      }
    } catch {
      if (!device.enabled && Notification.permission === "denied") {
        setDevice({ kind: "blocked" });
      } else {
        setError(device.enabled
          ? "Couldn’t turn off reminders. Try again."
          : "Couldn’t turn on reminders. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (device.kind === "loading" || device.kind === "hidden") return null;

  const buttonClass = "min-h-11 shrink-0 rounded-full border border-[var(--c-border)] px-4 py-2 text-xs font-semibold text-[var(--c-ink)] disabled:opacity-50";

  return (
    <aside aria-label="Program reminders" className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-bold text-[var(--c-ink)]">Program reminders</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--c-muted)]" aria-live="polite">
            {device.kind === "install"
              ? "On iPhone or iPad, add DeLoCo to your Home Screen and open it there to turn on reminders."
              : device.kind === "blocked"
                ? "Notifications are blocked. Allow them in this device’s settings to use reminders."
                : device.kind === "retry"
                  ? "Couldn’t check reminders for this device."
                  : device.kind === "ready" && device.enabled
                    ? device.blocked
                      ? "Reminders are enabled, but this device is blocking notifications."
                      : "On for this device. We’ll nudge you when a workout, habit, or check-in is due."
                    : "Get a nudge when a workout, habit, or check-in is due."}
          </p>
        </div>
        {device.kind === "ready" && (
          <button className={buttonClass} disabled={busy} type="button" onClick={toggle}>
            {busy ? "Updating…" : device.enabled ? "Turn off reminders" : "Enable reminders"}
          </button>
        )}
        {device.kind === "retry" && (
          <button className={buttonClass} type="button" onClick={() => setRevision((value) => value + 1)}>
            Try again
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-[var(--c-warn-ink)]" role="status">{error}</p>}
    </aside>
  );
}
