/* خدمة العمل: هيكل التطبيق للعمل دون اتصال + السور المحفوظة */
const SHELL = "mns-shell-v5";
const AUDIO = "mns-audio-v2";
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

/* ---------- الصوت ---------- */
function parseRange(header, size) {
  const m = /bytes\s*=\s*(\d*)\s*-\s*(\d*)/i.exec(header || "");
  if (!m) return null;
  let start = m[1] === "" ? null : parseInt(m[1], 10);
  let end = m[2] === "" ? null : parseInt(m[2], 10);
  if (start === null && end === null) return null;
  if (start === null) {            /* bytes=-N : آخر N بايت */
    const n = end || 0;
    start = Math.max(0, size - n);
    end = size - 1;
  } else if (end === null || end >= size) {
    end = size - 1;
  }
  if (start > end || start >= size) return { invalid: true };
  return { start, end };
}

async function audioResponse(req, url) {
  const range = req.headers.get("range");
  let cached = null;
  try { cached = await caches.match(url.href, { ignoreVary: true }); } catch (e) {}

  if (cached) {
    let blob = null;
    try { blob = await cached.blob(); } catch (e) {}
    const declared = Number(cached.headers.get("content-length") || 0);
    const complete = blob && blob.size > 0 && (!declared || blob.size === declared);

    if (complete) {
      if (!range) {
        return new Response(blob, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Content-Length": String(blob.size),
            "Accept-Ranges": "bytes"
          }
        });
      }
      const r = parseRange(range, blob.size);
      if (r && r.invalid) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + blob.size }
        });
      }
      if (r) {
        const part = blob.slice(r.start, r.end + 1, "audio/mpeg");
        return new Response(part, {
          status: 206,
          headers: {
            "Content-Type": "audio/mpeg",
            "Content-Length": String(part.size),
            "Content-Range": "bytes " + r.start + "-" + r.end + "/" + blob.size,
            "Accept-Ranges": "bytes"
          }
        });
      }
    } else {
      /* نسخة ناقصة أو تالفة: نحذفها ونجيب من الشبكة */
      try { const c = await caches.open(AUDIO); await c.delete(url.href); } catch (e) {}
    }
  }

  /* غير محفوظة: الشبكة هي اللي تخدم النطاقات كما هي */
  return fetch(req);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  if (/(^|\.)mp3quran\.net$/.test(url.hostname)) {
    event.respondWith(audioResponse(req, url));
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
