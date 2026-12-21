// Cache only the public offline page, the icon, and immutable build assets.
const PREFIX = "jmdelo-shell-";
const CACHE = PREFIX + "v2";
const OFFLINE = "/offline.html";
const SHELL = ["/icon.svg", OFFLINE];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/") ||
      url.pathname === "/pay" || url.pathname.startsWith("/pay/")) return;

  if (request.mode === "navigate" && request.destination === "document") {
    event.respondWith(fetch(request).catch(async () => {
      const cached = await (await caches.open(CACHE)).match(OFFLINE);
      if (!cached) return Response.error();
      return new Response(await cached.text(), {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          "Referrer-Policy": "no-referrer",
          "X-Trainer-Offline": "1",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok && response.type === "basic" && !response.redirected) {
        await cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })());
  }
});

const REMINDER_TAG = "deloco-program-reminder";
const APPOINTMENT_TAG = "deloco-appointment-reminder:";
const TEST_TAG = "deloco-test-reminder";
const TODAY_PATH = "/dashboard";
const DELIVERY_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (payload?.type === "trainer-reminder-test") {
    event.waitUntil(self.registration.showNotification("DeLoCo Training", {
      body: "Test notification. This was sent to your device only.",
      icon: "/icon.svg", tag: TEST_TAG,
    }));
    return;
  }
  if (payload?.type !== "trainer-reminder") return;

  const deliveryId = typeof payload.deliveryId === "string" && DELIVERY_ID.test(payload.deliveryId) ? payload.deliveryId : null;
  const appointment = deliveryId && payload.reminderKind === "appointment";
  // Always show fixed copy. The only payload data retained is an opaque event
  // identifier, never a destination, name, schedule, or coaching detail.
  event.waitUntil(self.registration.showNotification("DeLoCo Training", {
    body: appointment ? "Open DeLoCo to see what’s coming up." : "Open DeLoCo to see what’s due today.",
    icon: "/icon.svg",
    tag: appointment ? APPOINTMENT_TAG + deliveryId : REMINDER_TAG,
    ...(deliveryId ? { data: { deliveryId } } : {}),
  }));
});

self.addEventListener("notificationclick", (event) => {
  const { tag, data } = event.notification;
  if (tag === TEST_TAG) {
    event.notification.close();
    return;
  }
  const id = typeof data?.deliveryId === "string" && DELIVERY_ID.test(data.deliveryId) ? data.deliveryId : null;
  if (tag !== REMINDER_TAG && (!id || tag !== APPOINTMENT_TAG + id)) return;
  event.notification.close();
  const destination = new URL(TODAY_PATH, self.location.origin).href;
  const open = async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const today = tabs.find(({ url }) => {
      const page = new URL(url);
      return page.origin === self.location.origin && page.pathname === TODAY_PATH;
    });
    if (today) {
      try {
        return await today.focus();
      } catch {
        // It may have closed after matchAll. Open the known destination instead.
      }
    }
    return self.clients.openWindow(destination);
  };
  const mark = id ? fetch(new URL("/api/client/reminders/open", self.location.origin), {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
  }).catch(() => undefined) : Promise.resolve();
  event.waitUntil(Promise.all([open(), mark]));
});
