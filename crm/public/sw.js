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
const TODAY_PATH = "/dashboard";

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (payload?.type !== "trainer-reminder") return;

  // Fixed, private lock-screen copy. Never display schedule, status, name, or
  // other data supplied by a push payload.
  event.waitUntil(self.registration.showNotification("DeLoCo Training", {
    body: "Open DeLoCo to see what’s due today.",
    icon: "/icon.svg",
    tag: REMINDER_TAG,
  }));
});

self.addEventListener("notificationclick", (event) => {
  if (event.notification.tag !== REMINDER_TAG) return;
  event.notification.close();
  const destination = new URL(TODAY_PATH, self.location.origin).href;
  event.waitUntil((async () => {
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
  })());
});
