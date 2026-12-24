const CACHE_PREFIX = "btracker-html-";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname !== "/tracker.html") return;

  const version = url.searchParams.get("v") || "dev";
  const cacheName = CACHE_PREFIX + version;

  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;

      const networkRes = await fetch(req);
      if (networkRes && networkRes.ok) {
        await cache.put(req, networkRes.clone());
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== cacheName)
            .map((k) => caches.delete(k))
        );
      }
      return networkRes;
    })
  );
});
