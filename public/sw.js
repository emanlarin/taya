/* Taya's service worker: shows push notifications and opens the right page when tapped.
   It caches nothing, so it can never serve a stale balance. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "May bago sa Taya!", {
      body: data.body || "Uy, i-check mo ang Taya.",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag,
      lang: "en-PH",
      vibrate: [80, 40, 80],
      data: { url: data.url || "/notifications" },
      actions: [{ action: "open", title: "Tingnan" }],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = new URL(event.notification.data?.url || "/notifications", self.location.origin);
  if (target.origin !== self.location.origin) target = new URL("/notifications", self.location.origin);
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) {
        try {
          await client.focus();
          await client.navigate(target.href);
          return;
        } catch {
          /* that window can't be driven: try the next, or open a new one */
        }
      }
      await self.clients.openWindow(target.href);
    })()
  );
});
