"use client";

import { useEffect, useState } from "react";

const API = "/api/client/reminders";
type State =
  | { kind: "loading" | "unavailable" | "inactive" | "unsupported" | "install" | "blocked" | "retry" }
  | { kind: "ready"; registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer> | null; subscription: PushSubscription | null; enabled: boolean; blocked: boolean; inactive: boolean };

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

async function inspectDevice(signal: AbortSignal, active: boolean): Promise<State> {
  if (needsAppleHomeScreen()) return { kind: active ? "install" : "inactive" };
  if (!("serviceWorker" in navigator) || typeof window.PushManager !== "function" || !("Notification" in window)) {
    return { kind: active ? "unsupported" : "inactive" };
  }
  let key: Uint8Array<ArrayBuffer> | null = null;
  if (active) {
    const response = await fetch(API, { cache: "no-store", signal });
    if (response.ok) {
      const { available, publicKey } = await response.json();
      if (available === true && typeof publicKey === "string" && publicKey) key = decodeApplicationKey(publicKey);
    }
  }
  // No enrollment without a tap. For paused or unconfigured accounts, inspect
  // only an existing registration so they can revoke any prior opt-in.
  const registration = key
    ? await navigator.serviceWorker.register("/sw.js")
    : await navigator.serviceWorker.getRegistration();
  const ready = registration?.active ? registration : key ? await navigator.serviceWorker.ready : null;
  const existing = ready ? await ready.pushManager.getSubscription() : null;
  const enabled = existing ? await deviceEnabled(existing.endpoint, signal) : false;
  if (!enabled && !active) return { kind: "inactive" };
  if (!enabled && (!key || !ready)) return { kind: "unavailable" };
  if (!enabled && Notification.permission === "denied") return { kind: "blocked" };
  if (!ready) return { kind: "unavailable" };
  return { kind: "ready", registration: ready, key, subscription: existing, enabled, blocked: Notification.permission === "denied", inactive: !active };
}

function statusText(device: State): string {
  switch (device.kind) {
    case "loading": return "Checking notifications on this device…";
    case "inactive": return "Program reminders are available when your athlete account is active.";
    case "unsupported": return "This browser doesn’t support push notifications. Try Chrome on Android or the DeLoCo Home Screen app on iPhone.";
    case "unavailable": return "Program reminders are currently unavailable. Try again later.";
    case "install": return "On iPhone or iPad, add DeLoCo to your Home Screen and open it there to turn on reminders.";
    case "blocked": return "Notifications are blocked. Allow them in this device’s settings to use reminders.";
    case "retry": return "Couldn’t check reminders for this device.";
    case "ready":
      if (!device.enabled) return "Get a nudge when something in your coaching plan is due.";
      if (device.inactive) return "Your account isn’t active, so reminders are paused. You can still turn them off for this device.";
      if (!device.key) return "Reminders are unavailable right now. You can still turn them off for this device.";
      if (device.blocked) return "Reminders are enabled, but this device is blocking notifications.";
      return "On for this device. We’ll nudge you when something in your coaching plan is due.";
  }
}

export function ProgramReminderControl({ active, preview = false }: { active: boolean; preview?: boolean }) {
  if (preview) return <section id="notifications" aria-label="Notifications" className="rounded-2xl border border-[var(--c-border)] bg-[var(--c-surface)] p-4"><h2 className="text-sm font-bold text-[var(--c-ink)]">Notifications</h2><p className="mt-1 text-xs leading-relaxed text-[var(--c-muted)]">You’re in a trainer preview. Sign in with an active athlete account to enable reminders on your device. Trainers can send a private delivery test from Test accounts.</p></section>;
  return <AthleteReminderControl active={active} />;
}
function AthleteReminderControl({ active }: { active: boolean }) {
  const [device, setDevice] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [test, setTest] = useState("");

  useEffect(() => {
    if (busy) return;
    let controller: AbortController | undefined;

    function reload() {
      controller?.abort();
      const check = new AbortController();
      controller = check;
      void inspectDevice(check.signal, active).then(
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
  }, [revision, busy, active]);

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
        if (!active || !device.key) return;
        const key = device.key;
        const manager = device.registration.pushManager;
        const existing = device.subscription;
        const subscribe = () => manager.subscribe({ applicationServerKey: key, userVisibleOnly: true });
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

  async function testNotification() {
    if (device.kind !== "ready" || !device.enabled || device.blocked || device.inactive) return;
    try {
      await device.registration.showNotification("DeLoCo Training", { body: "Local notification test. This checks your device display, not server delivery.", icon: "/icon.svg", tag: "deloco-test-reminder" });
      setTest("Test displayed on this device. Check your notification shade.");
    } catch { setTest("Could not show the test. Check your browser and device notification settings."); }
  }
  const buttonClass = "min-h-11 shrink-0 rounded-full border border-[var(--c-border)] px-4 py-2 text-xs font-semibold text-[var(--c-ink)] disabled:opacity-50";

  return (
    <section id="notifications" aria-labelledby="athlete-notifications-heading" className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 id="athlete-notifications-heading" className="text-sm font-bold text-[var(--c-ink)]">Notifications</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--c-muted)]" aria-live="polite">
            {statusText(device)}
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
      {device.kind === "ready" && device.enabled && !device.blocked && !device.inactive && <div className="mt-3"><button type="button" className={buttonClass} onClick={() => void testNotification()}>Test notification on this device</button><p className="mt-1 text-xs text-[var(--c-muted)]">Checks your device notification display, not server push delivery.</p>{test && <p role="status" className="mt-1 text-xs text-[var(--c-muted)]">{test}</p>}</div>}
      <p className="mt-2 text-xs leading-relaxed text-[var(--c-muted)]">
        Reminders don’t show private coaching details on your lock screen. Your coach can see whether a reminder was sent or opened. Completions come from your existing coaching records.
      </p>
      {error && <p className="mt-2 text-xs text-[var(--c-warn-ink)]" role="status">{error}</p>}
    </section>
  );
}
