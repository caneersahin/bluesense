// BlueSense Home — minimal service worker.
// Amaç: PWA'yı kurulabilir kılmak ve uygulama kabuğunu çevrimdışı sunmak.
// Canlı veriler (API) ağdan gelir; eskimiş veri göstermemek için cache'lenmez.
const CACHE = "bluesense-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // API isteklerini asla cache'leme — her zaman ağdan al.
  if (url.pathname.startsWith("/api/")) return;

  // Diğerleri: önce ağ, başarısızsa cache (çevrimdışı kabuk).
  event.respondWith(
    fetch(request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(request).then((r) => r ?? caches.match("/"))),
  );
});
