/* Bayan service worker v8: fresh when online, readable when not. */
const CACHE = "bayan-v11";
const SHELL = ["./app.html", "./manifest.webmanifest", "./index.json", "./quiz.json", "./quiz3.json", "./topics.json",
  "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png", "./favicon-32.png",
  "./og-1200x630.png", "./fonts.css", "./fonts/AmiriQuran-400-arabic.woff2", "./fonts/AmiriQuran-400-latin.woff2",
  "./fonts/Inter-400-latin.woff2", "./fonts/Inter-500-latin.woff2", "./fonts/Inter-600-latin.woff2",
  "./fonts/PlayfairDisplay-600-latin.woff2", "./fonts/PlayfairDisplay-700-latin.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => { if (e.data === "skip-waiting") self.skipWaiting(); });

function withTimeout(p, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (err) => { clearTimeout(t); reject(err); });
  });
}

async function freshThenCache(req, ms) {
  const c = await caches.open(CACHE);
  try {
    const r = await withTimeout(fetch(new Request(req, { cache: "reload", credentials: "same-origin" })), ms);
    if (r && r.ok) {
      const copy = r.clone();
      if (/\.json$/i.test(new URL(req.url).pathname)) {
        copy.json().then(() => c.put(req, r.clone())).catch(() => {});
      } else {
        c.put(req, copy).catch(() => {});
      }
      return r;
    }
    throw new Error("bad status " + (r && r.status));
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;


  /* one escape hatch that always works: /?reset=1 clears every cache and refetches */
  if (url.searchParams.has("reset")) {
    e.respondWith((async () => {
      try { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } catch (err) {}
      try { self.skipWaiting(); } catch (err) {}
      const clean = new URL(req.url); clean.searchParams.delete("reset");
      try { return await fetch(new Request(clean.toString(), { cache: "reload" })); }
      catch (err) { return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } }); }
    })());
    return;
  }

  if (req.mode === "navigate" || url.pathname.endsWith("/app.html") || url.pathname.endsWith("/")) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const r = await withTimeout(fetch(new Request(req.url, { cache: "reload", credentials: "same-origin" })), 12000);
        if (r && r.ok) { c.put("./app.html", r.clone()).catch(() => {}); return r; }
        throw new Error("status");
      } catch (err) {
        const hit = await c.match("./app.html", { ignoreSearch: true });
        return hit || new Response(
          "<!doctype html><meta name=viewport content='width=device-width'><body style='font:16px system-ui;padding:2rem;background:#F7F4EF;color:#1A2B3C'>" +
          "<h1>Bayan is offline</h1><p>This page has not been saved on this device yet. Reconnect once and it will work offline.</p>",
          { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 200 }
        );
      }
    })());
    return;
  }

  if (url.pathname.includes("/chapters/") || /\.json$/.test(url.pathname)) {
    e.respondWith(freshThenCache(req, 9000));
    return;
  }

  if (/\.(png|svg|webp|jpg|woff2|css)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) {
        fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()); }).catch(() => {});
        return hit;
      }
      try {
        const r = await fetch(req);
        if (r && r.ok) c.put(req, r.clone()).catch(() => {});
        return r;
      } catch (err) { return Response.error(); }
    })());
  }
});
