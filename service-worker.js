/* Offline support for ¡Aventura Español!
   Network-first so updates show whenever you're online, with a cached
   fallback so the app still opens with no connection. */
const CACHE = "aventura-v4";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./fonts/nunito-latin.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Same-site files are revalidated with the server ("no-cache"), so a fresh
  // deploy shows up at once instead of after the 10-minute HTTP cache.
  const sameSite = new URL(e.request.url).origin === self.location.origin;
  e.respondWith(
    fetch(e.request, sameSite ? { cache: "no-cache" } : undefined)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html")))
  );
});
