const DEFAULT_ICON = "/favicons/android-chrome-192x192.png";
/** The page shown for a page opened with no connection; built from src/lib/pwa/offline-page.ts. */
const OFFLINE_URL = "/offline.html";
const OFFLINE_CACHE_PREFIX = "lax-bid-offline-";
const OFFLINE_CACHE = `${OFFLINE_CACHE_PREFIX}v1`;
const DEFAULT_BADGE = "/favicons/favicon-32x32.png";

function parsePushPayload(event) {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Update", body: event.data?.text() ?? "" };
  }
  const title = typeof data.title === "string" ? data.title : "Auction update";
  const body = typeof data.body === "string" ? data.body : "";
  const url = typeof data.url === "string" ? data.url : "/";
  const tag = typeof data.tag === "string" ? data.tag : "lax-notification";
  const icon = typeof data.icon === "string" ? data.icon : DEFAULT_ICON;
  const badge = typeof data.badge === "string" ? data.badge : DEFAULT_BADGE;
  return { title, body, url, tag, icon, badge };
}

self.addEventListener("push", (event) => {
  const { title, body, url, tag, icon, badge } = parsePushPayload(event);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  const origin = self.location.origin;
  const full = url.startsWith("http") ? url : `${origin}${url.startsWith("/") ? url : `/${url}`}`;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (!client.url.startsWith(origin) || !("focus" in client)) continue;
          if ("navigate" in client && typeof client.navigate === "function") {
            try {
              await client.navigate(full);
            } catch {
              // navigate() is not supported in all browsers; fall through to focus/openWindow.
            }
          }
          return client.focus();
        }
        return self.clients.openWindow(full);
      }),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      // Subscription may already be refreshed on pushManager when clients are open.
      await self.registration.pushManager.getSubscription();
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: "PUSH_SUBSCRIPTION_CHANGED" });
      }
    })(),
  );
});

// Offline fallback (CSW-59): keep the offline page, and show it when a page cannot be fetched.
/**
 * Best effort: a failed fetch of the offline page (a deploy race, a CDN error) must never fail the
 * worker's install, or push would stop updating with it. A miss is retried on activate and after
 * the next page that loads online.
 */
async function precacheOfflinePage() {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    if (await cache.match(OFFLINE_URL)) return;
    await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
  } catch {
    // Left for the next retry.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheOfflinePage());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(OFFLINE_CACHE_PREFIX) && key !== OFFLINE_CACHE)
          .map((key) => caches.delete(key)),
      );
      // Starts the page request alongside the worker, so the fallback costs online pages nothing.
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await precacheOfflinePage();
    })(),
  );
});

/** Pages only: every other request (data, images, scripts) goes to the network untouched. */
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        const response = preloaded ?? (await fetch(event.request));
        // Online again: fill in the offline page if install or activate could not.
        event.waitUntil(precacheOfflinePage());
        return response;
      } catch {
        const cache = await caches.open(OFFLINE_CACHE);
        return (await cache.match(OFFLINE_URL)) ?? Response.error();
      }
    })(),
  );
});
