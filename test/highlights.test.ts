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
  all(): El[] { return [this, ...this.children.flatMap((c) => (c instanceof El ? c.all() : []))]; }
  get text(): string { return this.children.map((c) => (c instanceof El ? c.text : c)).join(''); }
}
const stored = new Map([['kickabout.lang', 'pl']]), root = new El();
Object.assign(globalThis, {
  Node: El,
  addEventListener: () => {},
  document: { createElement: () => new El(), getElementById: () => root },
  localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) },
});
// Imported after the globals: some of these modules touch them when loaded.
const { SIM_VERSION } = await import('../src/sim.ts');
const { MatchRun, makeSpec } = await import('../src/match.ts');
const { DEFAULT_OPTIONS, addHighlights, highlights } = await import('../src/store.ts');
const { TEAMS } = await import('../src/data.ts');
const { highlightsScreen } = await import('../src/screens.ts');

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
