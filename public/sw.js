// КодексЪ CRM — service worker для офлайн-просмотра.
// Стратегии:
//   • навигация (HTML)  — network-first, офлайн → последняя закешированная страница;
//   • хешированные ассеты — cache-first (они неизменяемы);
//   • данные календаря (/rest/v1/calendar_events) — network-first, офлайн → кеш.
// Мутации (POST/PUT/PATCH/DELETE) и логин не трогаем — офлайн они просто не проходят
// (режим только для чтения). Онлайн всё работает как обычно.

const VERSION = "kodeks-v1";
const APP_CACHE = "kodeks-app-" + VERSION;
const DATA_CACHE = "kodeks-data-" + VERSION;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.endsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isAsset(url) {
  return url.pathname.startsWith("/assets/") ||
    /\.(js|mjs|css|woff2?|ttf|svg|png|jpg|jpeg|webp|ico)$/i.test(url.pathname);
}
function isCalendarData(url) {
  return url.pathname.includes("/rest/v1/calendar_events");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // мутации/логин — только онлайн
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // только свой домен (sb-proxy тоже свой)

  // Данные календаря: свежие онлайн, из кеша офлайн
  if (isCalendarData(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.status === 200) cache.put(req, fresh.clone());
        return fresh;
      } catch (e) {
        const cached = await cache.match(req, { ignoreVary: true });
        if (cached) return cached;
        throw e;
      }
    })());
    return;
  }

  // Хешированные ассеты: cache-first
  if (isAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      const fresh = await fetch(req);
      if (fresh && fresh.status === 200) cache.put(req, fresh.clone());
      return fresh;
    })());
    return;
  }

  // Навигация (HTML-страницы): network-first, офлайн → кеш
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.status === 200) cache.put(req, fresh.clone());
        return fresh;
      } catch (e) {
        const cached =
          (await cache.match(req)) ||
          (await cache.match("/calendar")) ||
          (await cache.match("/"));
        if (cached) return cached;
        throw e;
      }
    })());
    return;
  }
});
