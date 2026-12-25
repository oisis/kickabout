// Network first, cache fallback: always fresh online, playable offline after one visit.
const CACHE = 'kickabout-2'; // 'kickabout' (up to 2.5.0) also kept API answers
const ROOT = new URL('./', location.href); // the game's directory: /play/ on the website, / elsewhere
// Build files are named name-<hash>.ext: all releases of one file share a stem.
const stem = (path) => path.replace(/-[\w-]{8}(\.\w+)$/, '$1');
// The game page and the build files and fonts it names: enough to play offline after one visit. Sounds
// are cached as they are used (the game synthesises the ones it lacks). A failure fails the
// install, so the old worker and its cache stay.
async function precache() {
  const c = await caches.open(CACHE), page = await fetch(ROOT.href, { cache: 'no-cache' });
  if (!page.ok) throw new Error(`${page.status} ${ROOT.href}`);
  const files = (await page.clone().text()).match(/(?<=(?:src|href)=")[^"]*(?:assets|fonts)\/[^"]+/g) ?? [];
  await c.addAll(files.map((f) => new URL(f, ROOT).href));
  await c.put(ROOT.href, page);
}
/** Keeps a download; a new build file also drops its earlier releases. */
async function store(key, r) {
  const c = await caches.open(CACHE);
  await c.put(key, r);
  if (!key.startsWith(`${ROOT.href}assets/`)) return;
  for (const old of await c.keys()) if (old.url !== key && stem(old.url) === stem(key)) await c.delete(old);
}
self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), path = url.pathname;
  // Only the game's own files, never the API (it answers with personal data).
  if (e.request.method !== 'GET' || url.origin !== ROOT.origin || !path.startsWith(ROOT.pathname) || path.startsWith(`${ROOT.pathname}api/`)) return;
  const key = url.origin + path; // a query (?club, ?watch=…) does not change the file
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      // The cache is extra: the download is answered at once and no cache error can lose it.
      if (r.status === 200 && !/no-store/i.test(r.headers.get('cache-control') ?? '')) e.waitUntil(store(key, r.clone()).catch(() => {}));
      return r;
    } catch {
      return (await (await caches.open(CACHE)).match(key)) ?? Response.error();
    }
  })());
});
