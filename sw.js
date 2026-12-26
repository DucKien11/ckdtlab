const STATIC_CACHE = "ckdtlab-static-v3";
const RUNTIME_CACHE = "ckdtlab-runtime-v3";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./data/lessons.json",
  "./data/circuits.json",
  "./data/9.1.json",
  "./data/9.2.json",
  "./data/10.2.json",
  "./data/11.1.json",
  "./data/11.2.json",
  "./data/12.1.json",
  "./data/12.2.json",
  "./data/13.1.json",
  "./data/13.2.json",
  "./data/14.1.json",
  "./data/15.1.json",
  "./data/15.2.json",
  "./images/9.1-1.png",
  "./images/9.2-1.png",
  "./images/10.2-1.png",
  "./images/11.1-1.png",
  "./images/11.2-1.png",
  "./images/13.1-1.png",
  "./images/13.2-1.jpg",
  "./images/14.1-1.jpg",
  "./images/15.1-1.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          fetch(url, { cache: "no-cache" }).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      );
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "WARM_CACHE" && Array.isArray(event.data.urls)) {
    event.waitUntil(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        await Promise.allSettled(
          event.data.urls.map(async (url) => {
            const existing = await caches.match(url);
            if (!existing) {
              const res = await fetch(url);
              if (res.ok) await cache.put(url, res);
            }
          })
        );
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.hostname === "api.github.com") return;
  if (url.origin !== self.location.origin) return;

  // Ảnh lưu trực tiếp cục bộ trên trình duyệt (images/local-...) lấy thẳng từ RUNTIME_CACHE
  if (url.pathname.includes("/images/local-")) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => cached || new Response("", { status: 404 }))
    );
    return;
  }

  const isDynamicData =
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/");

  if (isDynamicData) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          return cached || caches.match("./index.html");
        })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
