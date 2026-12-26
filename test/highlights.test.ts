import test from 'node:test';
import assert from 'node:assert/strict';
import type { Highlight } from '../src/store.ts';
import type { App } from '../src/main.ts';

/** Just enough DOM and storage for the menus. */
class El {
  children: (El | string)[] = [];
  onclick = () => {};
  append(...c: (El | string)[]) { this.children.push(...c); }
  replaceChildren(...c: (El | string)[]) { this.children = c; }
  addEventListener(_: string, f: () => void) { this.onclick = f; }
  setAttribute() {}
  remove() {}
  all(): El[] { return [this, ...this.children.flatMap((c) => (c instanceof El ? c.all() : []))]; }
  get text(): string { return this.children.map((c) => (c instanceof El ? c.text : c)).join(''); }
}
const stored = new Map([['kickabout.lang', 'pl']]), root = new El();
Object.assign(globalThis, {
  Node: El,
  addEventListener: () => {},
  location: new URL('http://kickabout.test/'),
  document: { createElement: () => new El(), getElementById: () => root, body: new El() },
  localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) },
});
// Imported after the globals: some of these modules touch them when loaded.
const { SIM_VERSION } = await import('../src/sim.ts');
const { MatchRun, makeSpec } = await import('../src/match.ts');
const { DEFAULT_OPTIONS, addHighlights, highlights, options, saveOptions } = await import('../src/store.ts');
const { TEAMS } = await import('../src/data.ts');
const { highlightsScreen } = await import('../src/screens.ts');
const { clubMenu } = await import('../src/clubScreens.ts');
const { NORMAL } = await import('../src/ai.ts');

test('options stored without a level, or with an unknown one, load as normal', () => {
  for (const level of [undefined, 7]) {
    saveOptions({ ...DEFAULT_OPTIONS, level: level! });
    assert.equal(options().level, NORMAL);
  }
  for (const level of [0, 2]) {
    saveOptions({ ...DEFAULT_OPTIONS, level });
    assert.equal(options().level, level, 'a chosen level is kept');
  }
  stored.delete('kickabout.options');
});

test('the chosen level reaches the computer only against a human side', () => {
  /** What the home computer presses over the first 50 seconds against an idle side. */
  const words = (away: number, level: number) => {
    const o = { ...DEFAULT_OPTIONS, level, autoReplay: false };
    const spec = makeSpec({ team: TEAMS[0], human: 0 }, { team: TEAMS[1], human: away }, o, {}, 1);
    const run = new MatchRun({ ...spec, record: true }, { bits: () => 0 } as never);
    for (let i = 0; i < 200; i++) run.update(250);
    return run.recorded;
  };
  assert.notDeepEqual(words(1, 0), words(1, NORMAL));
  assert.deepEqual(words(0, 0), words(0, NORMAL), 'computer v computer stays at normal');
});

test('a prize match is at normal whatever the option says', async () => {
  saveOptions({ ...DEFAULT_OPTIONS, level: 0 });
  const match = { id: 'm', seed: 1, minutes: 5, pitch: 4, home: TEAMS[0], away: TEAMS[1], reward: { win: 2, draw: 1 } };
  const mine = { coins: 0, offers: [], rewardsLeft: { cpu: 1 }, club: { name: 'A', rating: 1, price: 1, sponsors: [] } };
  globalThis.fetch = async (url) => Response.json(String(url).endsWith('/me/club') ? mine : match);
  let level: number | undefined;
  const app = { startMatch: (spec) => { level = spec.level; } } as App;
  const click = async (label: string) => {
    root.all().find((e) => e.text.startsWith(label) && e.children.length === 1)!.onclick();
    await new Promise((r) => setTimeout(r));
  };
  await clubMenu(app);
  await click('Mecz o nagrodę');
  await click('Losuj rywala');
  assert.equal(level, NORMAL);
  stored.delete('kickabout.options');
});

test('a highlight from another version is listed, marked and never played', () => {
  const run = new MatchRun(makeSpec({ team: TEAMS[0], human: 0 }, { team: TEAMS[1], human: 0 }, DEFAULT_OPTIONS), null!);
  run.update(100);
  const now = run.clip(0, 'new')!;
  assert.equal(now.sim, SIM_VERSION, 'a recorded highlight carries the version');
  // As saved or imported before the version was stored (the state may be anything), or by another version.
  const none = { ...now, title: 'unversioned', sim: undefined, start: {} } as Highlight;
  addHighlights([none, { ...now, title: 'older', sim: SIM_VERSION - 1 }, now]);

  const played: string[] = [];
  highlightsScreen({ playHighlight: (h: Highlight, done: () => void) => { played.push(h.title); done(); } } as App);
  const list = root.all();
  const row = (name: string) => list.filter((e) => e.children.length > 1 && (e.children[0] as El).text?.startsWith(name)).at(-1)!;
  for (const name of ['unversioned', 'older']) {
    assert.match(row(name).text, /nie do odtworzenia/, name);
    assert.deepEqual(row(name).children.slice(1).map((c) => (c as El).text), ['✕'], 'can only be deleted');
  }
  assert.doesNotMatch(row('new').text, /nie do odtworzenia/);
  list.find((e) => e.text === '▶ Odtwórz wszystkie')!.onclick();
  assert.deepEqual(played, ['new']);
  row('unversioned').all().find((e) => e.text === '✕')!.onclick();
  assert.deepEqual(highlights().map((h) => h.title), ['older', 'new']);
});
