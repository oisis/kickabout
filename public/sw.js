// Network first, cache fallback: always fresh online, playable offline after one visit.
const CACHE = 'kickabout-2'; // 'kickabout' (up to 2.5.0) also kept API answers
const ROOT = new URL('./', location.href); // the game's directory: /play/ on the website, / elsewhere
// Build files are named name-<hash>.ext: all releases of one file share a stem.
const stem = (path) => path.replace(/-[\w-]{8}(\.\w+)$/, '$1');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), path = url.pathname;
  // Only the game's own files, never the API (it answers with personal data).
  if (e.request.method !== 'GET' || url.origin !== ROOT.origin || !path.startsWith(ROOT.pathname) || path.startsWith(`${ROOT.pathname}api/`)) return;
  const key = url.origin + path; // a query (?club, ?watch=…) does not change the file
  e.respondWith(caches.open(CACHE).then(async (c) => {
    try {
      const r = await fetch(e.request);
      if (r.status === 200 && !r.headers.get('cache-control')?.includes('no-store')) {
        if (path.startsWith(`${ROOT.pathname}assets/`)) {
          for (const old of await c.keys()) if (old.url !== key && stem(old.url) === stem(key)) await c.delete(old);
        }
        c.put(key, r.clone());
      }
      return r;
    } catch {
      return (await c.match(key)) ?? Response.error();
    }
  }));
});
