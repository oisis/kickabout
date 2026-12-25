import test from 'node:test';
import assert from 'node:assert/strict';
import { create, record, roundFixtures, simulate, standings, stageName, matchRules, PRESETS, DEFAULT_RULES, roundRobin, type Competition } from '../src/competition.ts';
import { TEAMS, team } from '../src/data.ts';

function playOut(c: Competition) {
  for (let guard = 0; !c.winner && guard < 200; guard++) {
    for (const f of roundFixtures(c).filter((x) => !x.result)) {
      if (!f.home || !f.away) { record(c, f, { h: 0, a: 0 }, []); continue; }
      const { result, goals } = simulate(c, f, team(f.home), team(f.away));
      record(c, f, result, goals);
    }
  }
}

test('round robin: everyone meets everyone once per cycle, home and away swap', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const fx = roundRobin(ids, 2);
  assert.equal(fx.length, 30);
  for (const x of ids) for (const y of ids) if (x !== y) assert.equal(fx.filter((f) => f.home === x && f.away === y).length, 1);
  for (let r = 0; r < 10; r++) assert.equal(new Set(fx.filter((f) => f.round === r).flatMap((f) => [f.home, f.away])).size, 6);
});

test('every preset competition plays out to a single winner', () => {
  for (const p of PRESETS) {
    const c = create(p.name, p.kind, p.teams(TEAMS), {}, { ...DEFAULT_RULES, ...p.rules });
    playOut(c);
    assert.ok(c.winner && c.teams.includes(c.winner), p.name);
    assert.ok(c.fixtures.every((f) => f.result), p.name);
  }
});

test('league table counts points and sorts by points then goal difference', () => {
  const c = create('L', 'league', ['a', 'b', 'c'], {}, { ...DEFAULT_RULES, rounds: 1 });
  for (const f of c.fixtures) f.result = f.home === 'a' || f.away === 'a' ? (f.home === 'a' ? { h: 2, a: 0 } : { h: 0, a: 2 }) : { h: 1, a: 1 };
  const t = standings(c, c.teams);
  assert.deepEqual(t.map((r) => [r.team, r.pts]), [['a', 6], ['b', 1], ['c', 1]]);
});

test('two-legged tie: away goals decide a level aggregate', () => {
  const c = create('C', 'cup', ['a', 'b'], {}, { ...DEFAULT_RULES, legs: 2, awayGoals: true });
  const [l1, l2] = c.fixtures;
  record(c, l1, { h: 2, a: 1 }, []); // away side scored 1 away goal
  record(c, l2, { h: 1, a: 0 }, []); // 2:2 on aggregate, l2.home scored 1 away goal in leg 1
  assert.equal(c.winner, l2.home);
});

/** A cup drawn without shuffle surprises: `n` teams, so n = 2 is a final. */
const cup = (n: number, rules: object = {}) => create('C', 'cup', TEAMS.slice(0, n).map((x) => x.id), {}, { ...DEFAULT_RULES, ...rules });

test('continental finals are one match, the rounds before them two legs', () => {
  for (const name of ['Puchar Kontynentu', 'Tarcza Kontynentu']) {
    const p = PRESETS.find((x) => x.name === name)!;
    const c = create(p.name, p.kind, p.teams(TEAMS), {}, { ...DEFAULT_RULES, ...p.rules });
    playOut(c);
    const ko = c.fixtures.filter((f) => f.stage === 'cup');
    const final = roundFixtures(c, Math.max(...ko.map((f) => f.round)));
    assert.equal(final.length, 1, name);
    assert.equal(stageName(c, final[0].round), 'Finał');
    assert.equal(ko.filter((f) => f.tie === 0 && f.round >= final[0].round - 2).length, 3, `${name}: two-legged semi-final`);
  }
});

test('away goals are off by default: a level aggregate goes to penalties', () => {
  const c = cup(2, { legs: 2 });
  const [l1, l2] = c.fixtures;
  record(c, l1, { h: 2, a: 1 }, []);
  assert.equal(matchRules(c, l2).tie!.awayGoals, false);
  record(c, l2, { h: 1, a: 0, pens: [3, 4] }, []);
  assert.equal(c.winner, l2.away);
});

test('match setup: who plays extra time and penalties', () => {
  const none = { extraTime: false, penalties: false, tie: undefined };
  const both = { extraTime: true, penalties: true, tie: undefined };
  const single = cup(2);
  assert.deepEqual(matchRules(single, single.fixtures[0]), both);
  const two = cup(2, { legs: 2 });
  assert.deepEqual(matchRules(two, two.fixtures[0]), none);
  record(two, two.fixtures[0], { h: 2, a: 1 }, []);
  assert.deepEqual(matchRules(two, two.fixtures[1]), { ...both, tie: { agg: [1, 2], awayGoals: false } });
  const final = cup(2, { legs: 2, singleFinal: true });
  assert.equal(final.fixtures.length, 1);
  assert.deepEqual(matchRules(final, final.fixtures[0]), both);
  const league = create('L', 'league', ['a', 'b'], {}, DEFAULT_RULES);
  assert.deepEqual(matchRules(league, league.fixtures[0]), none);
});

test('extra time on with penalties off ends in a shoot-out, also in an old save', () => {
  const old = JSON.parse(JSON.stringify(cup(2, { penalties: false }))) as Competition;
  assert.equal(matchRules(old, old.fixtures[0]).penalties, true);
  const noExtra = cup(2, { extraTime: false });
  assert.deepEqual(matchRules(noExtra, noExtra.fixtures[0]), { extraTime: false, penalties: true, tie: undefined });
});

test('an old save with a two-legged final in progress finishes', () => {
  const fresh = cup(2, { legs: 2, awayGoals: true, penalties: false });
  record(fresh, fresh.fixtures[0], { h: 1, a: 1 }, []);
  const c = JSON.parse(JSON.stringify(fresh)) as Competition;
  assert.equal(stageName(c), 'Finał – mecz 2');
  assert.equal(stageName(c, 0), 'Finał – mecz 1');
  playOut(c);
  assert.ok(c.winner && c.teams.includes(c.winner));
});

test('computer fixtures never leave a tie level after extra time', () => {
  for (let i = 0; i < 500; i++) {
    const c = cup(2, { penalties: false });
    const [f] = c.fixtures;
    const { result } = simulate(c, f, team(f.home), team(f.away));
    assert.ok(result.h !== result.a || result.pens && result.pens[0] !== result.pens[1]);
  }
});
