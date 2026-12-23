/* Zuhause – Offline-Speicher.
   Mit Internet: beim Server nachfragen, ob es eine neue Version gibt; nur dann laden (und für offline merken).
   Ohne Internet oder bei sehr langsamem Netz: die zuletzt gemerkte Version nutzen.
   Fotos werden nur einmal geladen und dann aus dem Speicher genommen. */
const CACHE = "kochbuch-v1";
/* Nur eigene alte Speicher löschen: Andere Apps unter derselben Adresse (<konto>.github.io) teilen sich den Speicher mit dieser. */
const OWN = "kochbuch-";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(OWN) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  /* Fotos (fotos/<name>.bin): Name ändert sich mit dem Inhalt, also aus dem Speicher, sonst einmal laden */
  if (new URL(req.url).pathname.includes("/fotos/")) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }
  /* Sparsam (seit 17.12.2026): mit dem Merkmal der gemerkten Fassung fragen (If-None-Match / If-Modified-Since).
     Unverändert → der Server antwortet 304 ohne Inhalt und die gemerkte Fassung wird genommen. Schlüssel ohne ?-Teil,
     damit sich nicht für jede Abfrage von version.txt?t=… ein neuer Eintrag ansammelt. */
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const u = new URL(req.url); u.search = "";
    const key = req.mode === "navigate" ? "./index.html" : u.href;
    const cached = await cache.match(key, { ignoreSearch: true });
    const h = {};
    if (cached) {
      const et = cached.headers.get("ETag"), lm = cached.headers.get("Last-Modified");
      if (et) h["If-None-Match"] = et;
      if (lm) h["If-Modified-Since"] = lm;
    }
    const fromNet = fetch(req.url, { cache: "no-store", headers: h, credentials: "same-origin" }).then(res => {
      if (res && res.status === 304 && cached) return cached;
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    });
    fromNet.catch(() => {});
    const timeout = new Promise(r => setTimeout(r, 3500));
    try {
      const res = await Promise.race([fromNet, timeout]);
      if (res) return res;
    } catch (err) { /* offline */ }
    if (cached) return cached;
    return fromNet;
  })());
});
