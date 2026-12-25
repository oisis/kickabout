import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

/** public/sw.js as the website runs it (under /play/ by default), with an in-memory Cache Storage and network. */
function worker(network: (url: string) => Response, dir = '/play/') {
  const waits: Promise<unknown>[] = []; // what fetch events asked the browser to stay alive for
  const broken: { keys?: () => Promise<never> } = {}; // a test may make Cache Storage fail or hang
  const listeners: Record<string, (e: any) => void> = {};
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const s = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, s);
    return {
      put: async (url: string, r: Response) => { s.set(url, r); },
      addAll: async (urls: string[]) => {
        const got = urls.map((url) => [url, network(url)] as const);
        if (got.some(([, r]) => !r.ok)) throw new TypeError('addAll');
        for (const [url, r] of got) s.set(url, r);
      },
      match: async (url: string) => s.get(url)?.clone(),
      keys: async () => broken.keys?.() ?? [...s.keys()].map((url) => ({ url })),
      delete: async (req: { url: string }) => s.delete(req.url),
    };
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    URL, Response,
    location: new URL(`https://kickabout.test${dir}sw.js`),
    caches: { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) },
    fetch: async (req: string | { url: string }) => network(typeof req === 'string' ? req : req.url),
    self: { addEventListener: (type: string, f: (e: any) => void) => { listeners[type] = f; }, clients: { claim() {} }, skipWaiting() {} },
  });
  /** The worker's answer, or null when it leaves the request to the browser. */
  const get = async (path: string) => {
    const answers: Promise<Response>[] = [];
    listeners.fetch({ request: { method: 'GET', url: `https://kickabout.test${path}` }, respondWith: (p: Promise<Response>) => { answers.push(p); }, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
    return answers.length ? await answers[0] : null;
  };
  const lifecycle = async (type: 'install' | 'activate') => { let done: unknown; listeners[type]({ waitUntil: (p: unknown) => { done = p; } }); await done; };
  /** Waits for the cache work of the fetches so far. */
  const settle = () => Promise.all(waits);
  const cached = () => [...stores].flatMap(([, s]) => [...s.keys()].map((u) => u.replace('https://kickabout.test', '')));
  return { get, lifecycle, settle, cached, stores, open, broken };
}

test('the service worker keeps the game playable offline and nothing else', async () => {
  let online = true;
  const sw = worker((url) => {
    if (!online) throw new Error('offline');
    return new Response(url, { headers: url.includes('private') ? { 'cache-control': 'No-Store' } : {} });
  });
  await (await sw.open('kickabout')).put('https://kickabout.test/api/me', new Response('old'));
  await sw.lifecycle('activate');
  assert.deepEqual([...sw.stores.keys()], [], 'the old cache is gone');

  assert.equal(await sw.get('/api/me'), null);
  assert.equal(await sw.get('/config.js'), null);
  for (const path of ['/play/?watch=abc', '/play/private.json', '/play/audio/kick.ogg', '/play/assets/index-AAAAAAAA.js', '/play/assets/index-Bb_-bbbb.js']) { await sw.get(path); await sw.settle(); }
  assert.deepEqual(sw.cached(), ['/play/', '/play/audio/kick.ogg', '/play/assets/index-Bb_-bbbb.js'], 'no private answers, one build');

  online = false;
  assert.equal((await sw.get('/play/?club'))!.status, 200);
  assert.equal((await sw.get('/play/private.json'))!.type, 'error');
});

test('at the site root (preview) the API is still left alone', async () => {
  const sw = worker(() => new Response('x'), '/');
  assert.equal(await sw.get('/api/me'), null);
  assert.ok(await sw.get('/index.html'));
});

for (const [how, keys] of [['fails', () => Promise.reject(new Error('quota'))], ['hangs', () => new Promise<never>(() => {})]] as const) {
  test(`a download is answered even when the cache ${how}`, { timeout: 2000 }, async () => {
    const sw = worker((url) => new Response(url));
    sw.broken.keys = keys;
    const r = await sw.get('/play/assets/index-AAAAAAAA.js');
    assert.equal(await r!.text(), 'https://kickabout.test/play/assets/index-AAAAAAAA.js');
    if (how === 'fails') await sw.settle(); // the worker catches its own cache errors
  });
}

const PAGE = '<link rel="icon" href="icon.svg"><script src="../config.js"></script><script type="module" crossorigin src="./assets/index-AAAAAAAA.js"></script>';

test('installing caches the page and its build files, so the first visit is enough to play offline', async () => {
  let online = true;
  const sw = worker((url) => {
    if (!online) throw new Error('offline');
    return new Response(url.endsWith('/play/') ? PAGE : url);
  });
  await (await sw.open('kickabout')).put('https://kickabout.test/play/', new Response('2.5.0'));
  await sw.lifecycle('install');
  await sw.lifecycle('activate');
  online = false;
  assert.equal(await (await sw.get('/play/'))!.text(), PAGE);
  assert.equal((await sw.get('/play/assets/index-AAAAAAAA.js'))!.status, 200);
  assert.deepEqual([...sw.stores.keys()], ['kickabout-2']);
});

test('an install that cannot get every build file fails, keeping the old worker', async () => {
  const sw = worker((url) => (url.endsWith('/play/') ? new Response(PAGE) : new Response('', { status: 404 })));
  await assert.rejects(sw.lifecycle('install'));
});
