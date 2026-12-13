/* خدمة العمل: هيكل التطبيق للعمل دون اتصال + آخر سورة تم تشغيلها */
const SHELL = "mns-shell-v3";
const AUDIO = "mns-audio-v1";
const SHELL_URL = new URL("./index.html", self.location.href).href;
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon-32.png",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(SHELL_ASSETS.map((path) => cache.add(path).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== AUDIO).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  /* الصوت: من الذاكرة إن وُجدت السورة المخزّنة، وإلا بثّ مباشر */
  if (url.hostname === "cdn.mp3quran.net") {
    event.respondWith((async () => {
      const cached = await caches.match(req, { ignoreVary: true });
      if (cached) return cached;
      return fetch(req);
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  /* صفحات: الشبكة أولًا ثم الذاكرة */
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(SHELL);
        cache.put(SHELL_URL, res.clone());
        return res;
      } catch (e) {
        return (await caches.match(SHELL_URL)) || (await caches.match("./")) || Response.error();
      }
    })());
    return;
  }

  /* بقية ملفات الهيكل: الذاكرة أولًا */
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreVary: true });
    if (cached) return cached;
    return fetch(req);
  })());
});
