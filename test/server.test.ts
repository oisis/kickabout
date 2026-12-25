import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { WebSocket as ServerSocket } from 'ws';
import { startServer } from '../server/server.ts';
import { SIM_VERSION } from '../src/sim.ts';
import { TEAMS } from '../src/data.ts';

function client(url: string, join: object = {}) {
  const ws = new WebSocket(url);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', sim: SIM_VERSION, ...join }));
  const inbox: any[] = [];
  const waiters: ((m: any) => void)[] = [];
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); const w = waiters.shift(); if (w) w(m); else inbox.push(m); };
  const next = () => new Promise<any>((r) => { const m = inbox.shift(); if (m) r(m); else waiters.push(r); });
  return { ws, next, send: (m: object) => ws.send(JSON.stringify(m)) };
}

test('pairs two players and relays a frame once both inputs arrive', async () => {
  const http = startServer(0);
  await once(http, 'listening');
  const url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const a = client(url, { config: { team: { ...TEAMS[0], id: 'A' }, minutes: 5 } });
  assert.equal((await a.next()).t, 'wait');
  const b = client(url, { config: { team: { ...TEAMS[1], id: 'B' }, minutes: 10 } });
  const [sa, sb] = [await a.next(), await b.next()];
  assert.equal(sa.t, 'start');
  assert.equal(sa.seed, sb.seed);
  assert.deepEqual([sa.side, sb.side], [0, 1]);
  assert.deepEqual(sa.config, sb.config);
  assert.deepEqual([sa.config.home.id, sa.config.away.id], ['A', 'B']); // each brings its team
  assert.ok([5, 10].includes(sa.config.minutes) && sa.config.minutesDrawn, 'different lengths: one of the two is drawn');

  a.send({ t: 'in', k: 0, b: 5 });
  b.send({ t: 'in', k: 0, b: 2 ** 25 + 3 }); // masked to the 24-bit input word
  assert.deepEqual(await a.next(), { t: 'f', k: 0, b: [5, 3] });
  assert.deepEqual(await b.next(), { t: 'f', k: 0, b: [5, 3] });

  a.ws.close();
  assert.deepEqual(await b.next(), { t: 'bye', why: 'opponent-left' });
  http.closeAllConnections();
  http.close();
});

test('two lockstep clients play the same match through the server', async () => {
  const { Net } = await import('../src/net.ts');
  const { newMatch, step } = await import('../src/sim.ts');
  const { TEAMS, teamSetup } = await import('../src/data.ts');
  const setup = { teams: [teamSetup(TEAMS[0]), teamSetup(TEAMS[1])], minutes: 3, extraTime: false, penalties: false, pitch: 4 };
  const { cpuInput } = await import('../src/ai.ts');
  const http = startServer(0);
  await once(http, 'listening');
  const url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const peers = [new Net(url), new Net(url)].map((net) => ({ net, s: newMatch(1, setup) }));
  for (const p of peers) p.net.onStart = () => { p.s = newMatch(p.net.seed, setup); };

  const TICKS = 1200;
  while (peers.some((p) => p.s.frame < TICKS)) {
    for (const { net, s } of peers) {
      while (net.status === 'playing' && net.frames.has(s.frame) && s.frame < TICKS) {
        const k = s.frame;
        step(s, net.frames.get(k)!);
        net.frames.delete(k);
        net.input(k + net.delay, cpuInput(s, net.side)); // each side's own AI stands in for its human
        if (k % 120 === 0) net.check(k, s);
      }
    }
    assert.ok(peers.every((p) => p.net.status !== 'closed'), peers.map((p) => p.net.message).join(' '));
    await new Promise((r) => setTimeout(r, 1));
  }
  assert.deepEqual(peers[0].s, peers[1].s);
  assert.equal(peers[0].s.frame, TICKS);
  peers.forEach((p) => p.net.close());
  http.closeAllConnections();
  http.close();
});

test('private room: host gets a code, a friend joins with it, wrong codes are refused', async () => {
  const http = startServer(0);
  await once(http, 'listening');
  const url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const host = client(url, { room: 'new', config: { team: { ...TEAMS[0], id: 'H' } } });
  const { t, code } = await host.next();
  assert.equal(t, 'room');
  assert.match(code, /^[A-Z]{4}$/);
  const stranger = client(url, { room: 'ZZZZ', config: {} });
  assert.equal((await stranger.next()).t, 'bye');
  const quick = client(url, { config: {} }); // quick match must not land in the private room
  assert.equal((await quick.next()).t, 'wait');
  const friend = client(url, { room: code.toLowerCase(), config: { team: { ...TEAMS[1], id: 'F' } } });
  const [h, f] = [await host.next(), await friend.next()];
  assert.equal(h.t, 'start');
  assert.deepEqual([h.side, f.side, f.config.home.id, f.config.away.id], [0, 1, 'H', 'F']);
  for (const c of [host, stranger, quick, friend]) c.ws.close();
  http.closeAllConnections();
  http.close();
});

test('answers health checks and keeps static files to the website', async () => {
  const http = startServer(0);
  await once(http, 'listening');
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  assert.equal(await (await fetch(`${base}/healthz`)).text(), 'ok');
  assert.notEqual((await fetch(`${base}/index.html`)).status, 200); // pages come from the website image
  http.closeAllConnections();
  http.close();
});

test('server addresses: a domain means the website over TLS, an IP a LAN server', async () => {
  const { wsUrl } = await import('../src/net.ts');
  assert.equal(wsUrl('kickabout.oisis.pl', 'http:'), 'wss://kickabout.oisis.pl/ws'); // the app (http://localhost) typing the site
  assert.equal(wsUrl('kickabout.oisis.pl/ws', 'http:'), 'wss://kickabout.oisis.pl/ws');
  assert.equal(wsUrl('192.168.1.10:8787', 'http:'), 'ws://192.168.1.10:8787');
  assert.equal(wsUrl('localhost:8787', 'https:'), 'wss://localhost:8787');
  assert.equal(wsUrl('ws://10.0.2.2:8787', 'http:'), 'ws://10.0.2.2:8787');
});

/** A server to send junk to. Everything is closed after the test, also when it fails; `healthy` asks /healthz. */
async function hostile(t: TestContext) {
  const http = startServer(0);
  const clients: ReturnType<typeof client>[] = [];
  t.after(() => {
    for (const c of clients) c.ws.close();
    http.closeAllConnections();
    http.close();
  });
  await once(http, 'listening');
  const port = (http.address() as AddressInfo).port;
  const join = (config: object = {}, extra: object = {}) => {
    const c = client(`ws://127.0.0.1:${port}`, { config, ...extra });
    clients.push(c);
    return c;
  };
  /** A socket whose first message is `first`, sent as it is, instead of the usual join. */
  const open = (first: string) => {
    const c = join();
    c.ws.onopen = () => c.ws.send(first);
    return c;
  };
  const get = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).json() as Promise<any>;
  const healthy = async () => assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200);
  return { join, open, get, healthy, port };
}

// The timeout makes a message that never arrives a failure instead of a hang.
const LIMIT = { timeout: 5000 };

test('JSON that is not an object is ignored, before a join and during a match', LIMIT, async (t) => {
  const { join, healthy } = await hostile(t);
  const junk = ['null', '1', '"x"', '[]'];
  const a = join();
  a.ws.onopen = () => { // on a fresh socket: one that has a role already is not listened to anyway
    for (const raw of junk) a.ws.send(raw);
    a.send({ t: 'join', sim: SIM_VERSION });
  };
  assert.equal((await a.next()).t, 'wait');
  const b = join();
  assert.equal((await a.next()).t, 'start');
  assert.equal((await b.next()).t, 'start');
  for (const raw of junk) a.ws.send(raw);
  for (const p of [a, b]) p.send({ t: 'in', k: 0, b: 0 });
  assert.equal((await b.next()).t, 'f');
  await healthy();
});

// {"toString":1,"valueOf":1} throws as soon as anything converts it to a string or a number.
const BAD = { toString: 1, valueOf: 1 };
const team = TEAMS[0];
for (const [field, config] of Object.entries({
  'team.name': { team: { ...team, name: BAD } },
  'team.kits[0].shirt': { team: { ...team, kits: [{ ...team.kits[0], shirt: BAD }, team.kits[1]] } },
  'team.keeper': { team: { ...team, keeper: BAD } },
  minutes: { minutes: BAD },
})) {
  test(`an object as the guest's ${field} is dropped and the waiting host is paired`, LIMIT, async (t) => {
    const { join, healthy } = await hostile(t);
    const host = join();
    assert.equal((await host.next()).t, 'wait');
    join(config);
    assert.equal((await host.next()).t, 'start');
    await healthy();
  });
}

test('an oversized frame closes only its own socket', LIMIT, async (t) => {
  const { join, healthy } = await hostile(t);
  const a = join();
  assert.equal((await a.next()).t, 'wait');
  const closed = new Promise<CloseEvent>((r) => { a.ws.onclose = r; });
  a.ws.send('x'.repeat(70_000));
  assert.equal((await closed).code, 1009);
  await healthy();
});

const pause = () => new Promise((r) => setTimeout(r, 100)); // for messages the server answers with nothing
const deep = `{"0":1,"a":${'['.repeat(30_000)}${']'.repeat(30_000)}}`; // parses, but JSON.stringify overflows the stack on it (the "0" key forces the recursive path)
const deepJoin = `{"t":"join","sim":${SIM_VERSION},"config":{"team":${deep}}}`;

test('/live stays up when a team name is an object', LIMIT, async (t) => {
  const { join, get } = await hostile(t);
  const host = join();
  assert.equal((await host.next()).t, 'wait');
  join({ team: { ...team, name: BAD } });
  assert.equal((await host.next()).t, 'start');
  assert.equal((await get('/live'))[0].away.name, '?');
});

test('only known, validated settings are passed on', LIMIT, async (t) => {
  const { join, get } = await hostile(t);
  const host = join({ pad: 'x'.repeat(1000), pitch: 'grass', extraTime: 1, team: { kits: [{ shirt: 'x'.repeat(1000) }] } });
  assert.equal((await host.next()).t, 'wait');
  join();
  const { config } = await host.next();
  assert.deepEqual([config.pad, config.pitch, config.extraTime, config.home], [undefined, undefined, false, null]);
  assert.equal((await get('/live'))[0].home.shirt, '#dc2626');
});

test('a deeply nested team from the guest does not strand the host', LIMIT, async (t) => {
  const { join, open, healthy } = await hostile(t);
  const host = join();
  assert.equal((await host.next()).t, 'wait');
  open(deepJoin);
  assert.equal((await host.next()).t, 'start');
  await healthy();
});

test('a deeply nested team from the host does not cost the guest his match', LIMIT, async (t) => {
  const { join, open, healthy } = await hostile(t);
  const host = open(deepJoin);
  assert.equal((await host.next()).t, 'wait');
  assert.equal((await join().next()).t, 'start');
  await healthy();
});

test('a socket that makes the server throw is cut off at once, and its opponent is told', LIMIT, async (t) => {
  const { join } = await hostile(t);
  const host = join({ voice: true }, { room: 'new' });
  const { code } = await host.next();
  const friend = join({ voice: true }, { room: code });
  assert.equal((await host.next()).t, 'start');
  assert.equal((await friend.next()).t, 'start');
  const logged = t.mock.method(console, 'log');
  for (let i = 0; i < 20; i++) friend.ws.send(`{"t":"rtc","d":${deep}}`);
  assert.deepEqual(await host.next(), { t: 'bye', why: 'opponent-left' });
  await pause();
  assert.equal(logged.mock.calls.filter((c) => c.arguments[1] === 'błąd wiadomości:').length, 1);
});

test('a socket has one role: a spectator watches one match, once, and frees the seat when he leaves', LIMIT, async (t) => {
  const { join, open, get } = await hostile(t);
  const players = [];
  for (let i = 0; i < 2; i++) {
    const a = join();
    assert.equal((await a.next()).t, 'wait');
    players.push(a, join());
    assert.equal((await a.next()).t, 'start');
  }
  const [first, second] = (await get('/live')).map((m: any) => JSON.stringify({ t: 'watch', sim: SIM_VERSION, id: m.id }));
  const fan = open(first);
  assert.equal((await fan.next()).t, 'watch');
  for (const msg of [first, first, second, JSON.stringify({ t: 'join', sim: SIM_VERSION })]) fan.ws.send(msg);
  const waiting = join();
  assert.equal((await waiting.next()).t, 'wait');
  waiting.ws.send(first);
  await pause();
  const { watching, waiting: queued } = await get('/online');
  assert.deepEqual([watching, queued], [1, 1]);
  fan.ws.close();
  await pause();
  assert.deepEqual((await get('/live')).map((m: any) => m.spectators), [0, 0]);
  assert.equal((await get('/online')).watching, 0);
});

test('state hashes count only for frames already played', LIMIT, async (t) => {
  const { join } = await hostile(t);
  const a = join();
  assert.equal((await a.next()).t, 'wait');
  const b = join();
  assert.equal((await a.next()).t, 'start');
  const hashes = (k: number) => { a.send({ t: 'hash', k, h: 1 }); b.send({ t: 'hash', k, h: 2 }); };
  const frame = async (k: number) => {
    for (const p of [a, b]) p.send({ t: 'in', k, b: 0 });
    assert.equal((await a.next()).t, 'f');
  };
  hashes(0); // not played yet
  await pause();
  await frame(0);
  await frame(1);
  hashes(1); // no client checks this frame
  await pause();
  await frame(2);
  hashes(0);
  assert.deepEqual(await a.next(), { t: 'bye', why: 'desync' });
});

test('a failing hourly sweep is logged, not fatal', LIMIT, async (t) => {
  const dir = mkdtempSync(joinPath(tmpdir(), 'kickabout-'));
  t.mock.timers.enable({ apis: ['setInterval'] });
  const logged = t.mock.method(console, 'log');
  const http = startServer(0, { db: joinPath(dir, 'test.db') });
  t.after(() => { http.close(); rmSync(dir, { recursive: true }); });
  await once(http, 'listening');
  const db = new DatabaseSync(joinPath(dir, 'test.db'));
  db.exec('PRAGMA foreign_keys = OFF; DROP TABLE clubs');
  db.close();
  t.mock.timers.tick(3600_000);
  assert.ok(logged.mock.calls.some((c) => c.arguments[1] === 'błąd porządków w klubach:'));
});

test('a refused socket is not listened to while it closes', LIMIT, async (t) => {
  const { open, port } = await hostile(t);
  const watch = JSON.stringify({ t: 'watch', sim: SIM_VERSION, id: 'none' });
  const fan = open(watch);
  fan.ws.addEventListener('open', () => { for (let i = 0; i < 5; i++) fan.ws.send(watch); });
  assert.equal((await fan.next()).why, 'no-match');
  await pause();
  assert.match(await (await fetch(`http://127.0.0.1:${port}/metrics`)).text(), /watch_requests_total\{result="refused"\} 1\n/);
});

test('a player who does not read is cut off and his opponent is told', LIMIT, async (t) => {
  const { join } = await hostile(t);
  const a = join();
  assert.equal((await a.next()).t, 'wait');
  const b = join();
  assert.equal((await a.next()).t, 'start');
  assert.equal((await b.next()).t, 'start');
  // Filling real socket buffers takes megabytes: pretend instead. The host is sent each frame first.
  let stuck: ServerSocket | undefined;
  t.mock.getter(ServerSocket.prototype, 'bufferedAmount', function (this: ServerSocket) { return (stuck ??= this) === this ? 2 << 20 : 0; });
  for (const p of [b, a]) p.send({ t: 'in', k: 0, b: 0 });
  assert.equal((await b.next()).t, 'f'); // the loop goes on past the dropped socket
  assert.deepEqual(await b.next(), { t: 'bye', why: 'opponent-left' });
});
