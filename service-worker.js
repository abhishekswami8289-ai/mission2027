/* MISSION 2027 service worker — change VERSION whenever you update any file */
const VERSION = 'm2027-v7';
const FILES = ['./', './index.html', './style.css', './db.js', './app.js', './planner.js', './revision.js', './lectures.js',
  './syllabus.js', './formulas.js', './habits.js', './analytics.js', './settings.js', './manifest.json', './icons/icon.svg'];

// Save every app file on the phone when installed
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

// Remove old versions
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first with a 3-second limit (gets updates), otherwise the saved copy (works offline / on slow internet)
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
      ]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
