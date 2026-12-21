"use client";

import { useEffect, useState } from "react";

const api = "/api/test-accounts/push-self-test";
const keyForTestDevice = "deloco-notification-test-device-v1";

type DeviceState =
  | { kind: "loading" | "install" | "unsupported" | "blocked" | "shared" | "unavailable" }
  | { kind: "ready"; registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer>; subscription: PushSubscription | null };

function needsHomeScreen() {
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(display-mode: standalone)").matches;
  return apple && !standalone;
}

function decodeKey(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function deviceMark(endpoint: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
}

async function checkDevice(): Promise<DeviceState> {
  if (needsHomeScreen()) return { kind: "install" };
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { kind: "unsupported" };
  }
  if (Notification.permission === "denied") return { kind: "blocked" };
  const response = await fetch(api, { cache: "no-store" });
  if (!response.ok) return { kind: "unavailable" };
  const { available, publicKey } = await response.json();
  if (available !== true || typeof publicKey !== "string" || !publicKey) return { kind: "unavailable" };
  const registered = await navigator.serviceWorker.register("/sw.js");
  const registration = registered.active ? registered : await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription && localStorage.getItem(keyForTestDevice) !== await deviceMark(subscription.endpoint)) {
    return { kind: "shared" };
  }
  return { kind: "ready", registration, key: decodeKey(publicKey), subscription };
}

const guidance = {
  loading: "Checking whether this device can receive a test.",
  install: "On iPhone or iPad, add DeLoCo to your Home Screen, open it from there, and return to Test accounts.",
  unsupported: "This browser doesn’t support web push. Try Chrome on Android or the DeLoCo Home Screen app on iPhone.",
  blocked: "Notifications are blocked in this device’s settings.",
  shared: "This browser already has a notification subscription that wasn’t created here. Use a separate browser profile or a test device. We won’t change the existing subscription.",
  unavailable: "Push testing isn’t available right now.",
};

export function CoachPushSelfTest() {
  const [device, setDevice] = useState<DeviceState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let live = true;
    void checkDevice().then(
      (ready) => { if (live) setDevice(ready); },
      () => { if (live) setDevice({ kind: "unavailable" }); },
    );
    return () => { live = false; };
  }, []);

  async function send() {
    if (device.kind !== "ready" || busy) return;
    setBusy(true);
    setMessage("");
    try {
      // Start subscription in the original tap; iOS can reject a delayed
      // permission prompt. Existing subscriptions are used only if locally
      // recognized as a test. The server independently checks athlete use.
      const subscription = device.subscription ?? await device.registration.pushManager.subscribe({
        applicationServerKey: device.key, userVisibleOnly: true,
      });
      if (!device.subscription) {
        localStorage.setItem(keyForTestDevice, await deviceMark(subscription.endpoint));
        setDevice({ ...device, subscription });
      }
      const result = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const data = await result.json();
      if (result.ok && data.accepted === true) {
        setMessage("The push service accepted the test. Check this device for a DeLoCo Training test notification; acceptance doesn’t confirm that you saw it.");
      } else if (data.code === "in_use") {
        setDevice({ kind: "shared" });
      } else if (data.code === "rate_limited") {
        setMessage("A test was already attempted within the last hour.");
      } else if (data.code === "unconfirmed") {
        setMessage("We couldn’t confirm the result. Check this device before trying again later.");
      } else {
        setMessage("Couldn’t send a test. Check this device’s notification permission and try again later.");
      }
    } catch {
      if (Notification.permission === "denied") setDevice({ kind: "blocked" });
      else setMessage("Couldn’t send a test from this browser.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="coach-push-test" className="mt-6 rounded-2xl border border-field-line p-5">
    <h2 id="coach-push-test" className="text-lg font-black">Test notifications</h2>
    <p className="mt-1 text-sm text-field-muted">Send a one-off test to this browser only. It doesn’t enroll an athlete, enable recurring reminders, or count in Insights.</p>
    {device.kind === "ready"
      ? <button type="button" disabled={busy} onClick={send} className="mt-3 min-h-11 rounded-lg bg-field-forest px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? "Sending…" : "Send test to this device"}</button>
      : <p className="mt-3 text-sm" role="status">{guidance[device.kind]}</p>}
    {message && <p className="mt-3 text-sm" role="status">{message}</p>}
  </section>;
}
