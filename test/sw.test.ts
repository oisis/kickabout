import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

/** public/sw.js as the website runs it (under /play/ by default), with an in-memory Cache Storage and network. */
function worker(network: (url: string) => Response, dir = '/play/') {
  const listeners: Record<string, (e: any) => void> = {};
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const s = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, s);
    return {
      put: async (url: string, r: Response) => { s.set(url, r); },
      match: async (url: string) => s.get(url)?.clone(),
      keys: async () => [...s.keys()].map((url) => ({ url })),
      delete: async (req: { url: string }) => s.delete(req.url),
    };
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    URL, Response,
    location: new URL(`https://kickabout.test${dir}sw.js`),
    caches: { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) },
    fetch: async (req: { url: string }) => network(req.url),
    self: { addEventListener: (type: string, f: (e: any) => void) => { listeners[type] = f; }, clients: { claim() {} }, skipWaiting() {} },
  });
  /** The worker's answer, or null when it leaves the request to the browser. */
  const get = async (path: string) => {
    const answers: Promise<Response>[] = [];
    listeners.fetch({ request: { method: 'GET', url: `https://kickabout.test${path}` }, respondWith: (p: Promise<Response>) => { answers.push(p); } });
    return answers.length ? await answers[0] : null;
  };
  const activate = async () => { let done: unknown; listeners.activate({ waitUntil: (p: unknown) => { done = p; } }); await done; };
  const cached = () => [...stores].flatMap(([, s]) => [...s.keys()].map((u) => u.replace('https://kickabout.test', '')));
  return { get, activate, cached, stores, open };
}

test('the service worker keeps the game playable offline and nothing else', async () => {
  let online = true;
  const sw = worker((url) => {
    if (!online) throw new Error('offline');
    return new Response(url, { headers: url.includes('private') ? { 'cache-control': 'no-store' } : {} });
  });
  await (await sw.open('kickabout')).put('https://kickabout.test/api/me', new Response('old'));
  await sw.activate();
  assert.deepEqual([...sw.stores.keys()], [], 'the old cache is gone');

  assert.equal(await sw.get('/api/me'), null);
  assert.equal(await sw.get('/config.js'), null);
  for (const path of ['/play/?watch=abc', '/play/private.json', '/play/audio/kick.ogg', '/play/assets/index-AAAAAAAA.js', '/play/assets/index-Bb_-bbbb.js']) await sw.get(path);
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
