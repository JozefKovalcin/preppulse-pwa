/* global self, caches */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      const clients = await self.clients.matchAll({ type: "window" });
      await self.registration.unregister();
      for (const client of clients) {
        await client.navigate("https://preppulse-pwa.web.app/");
      }
    })()
  );
});
