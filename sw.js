const STATIC_CACHE = "ckdtlab-static-v2";
const RUNTIME_CACHE = "ckdtlab-runtime-v2";

// Nạp sẵn toàn bộ giao diện, cả 12 file dữ liệu bài học và toàn bộ ảnh mạch ngay lần mở đầu tiên có mạng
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

// Nhận danh sách URL từ trang chính để cache bổ sung mọi ảnh mới upload lên GitHub repo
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

  // Không cache các cuộc gọi tới GitHub API
  if (url.hostname === "api.github.com") return;

  // Chỉ xử lý tài nguyên cùng origin
  if (url.origin !== self.location.origin) return;

  // Network-First cho JSON và HTML để luôn cập nhật mới nhất khi có mạng, mất mạng rơi về Cache ngay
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

  // Cache-First kèm cập nhật ngầm cho ảnh, CSS, JS, tài liệu gốc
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
