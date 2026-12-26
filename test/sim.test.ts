import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { newMatch, step, cmd, W, H, M, CIRCLE_R, PEN_SPOT, BALL_R, LINE_HALF, BOX_HALF, BOX_DEPTH, GOAL_HALF, CROSSBAR, POST_R, KICK, UP, DOWN, LEFT, RIGHT, CMD_PAUSE, CMD_SUB, offsideLine, vecBits, lineOf, stoppage, minute, type State, type Ball, type MatchSetup } from '../src/sim.ts';
import { cpuInput, NORMAL } from '../src/ai.ts';
import { TEAMS, teamSetup } from '../src/data.ts';
import type { MatchRun } from '../src/match.ts';

const setup = (o: Partial<MatchSetup> = {}): MatchSetup => ({
  teams: [teamSetup(TEAMS[0]), teamSetup(TEAMS[1])], minutes: 2, extraTime: false, penalties: false, pitch: 4, ...o,
});

function play(seed: number, o: Partial<MatchSetup> = {}, frames = Infinity): State {
  const s = newMatch(seed, setup(o));
  for (let i = 0; i < frames && s.phase !== 'end'; i++) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
  return s;
}

function assertIntegers(v: unknown, path = 'state'): void {
  if (typeof v === 'number') assert.ok(Number.isInteger(v), `${path} = ${v}`);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) assertIntegers(x, `${path}.${k}`);
}

test('same seed and inputs replay the same match (lockstep contract)', () => {
  assert.deepEqual(play(42, {}, 4000), play(42, {}, 4000));
});

test('CPU vs CPU reaches full time on every pitch with integer-only state', (t) => {
  for (let pitch = 0; pitch < 7; pitch++) {
    const s = play(7 + pitch, { pitch });
    assert.equal(s.phase, 'end');
    assertIntegers(s);
    for (const t of [0, 1]) assert.ok(s.stats.onTarget[t] <= s.stats.shots[t], `on target ${s.stats.onTarget} > shots ${s.stats.shots}`);
    t.diagnostic(`pitch ${pitch}: ${s.score.join(':')} shots ${s.stats.shots} fouls ${s.stats.fouls} cards ${s.stats.yellow}/${s.stats.red} subs left ${s.subsLeft}`);
  }
});

test('the computer at normal level plays exactly as recorded', () => {
  const words = createHash('sha256');
  let shootouts = 0;
  for (let pitch = 0; pitch < 7; pitch++) {
    const s = newMatch(1 + pitch, setup({ teams: [teamSetup(TEAMS[2 * pitch]), teamSetup(TEAMS[2 * pitch + 1])], minutes: 5, extraTime: true, penalties: true, pitch }));
    while (s.phase !== 'end') {
      const inputs = [cpuInput(s, 0), cpuInput(s, 1)];
      words.update(`${inputs};`);
      step(s, inputs);
    }
    if (s.so) shootouts++;
  }
  assert.ok(shootouts > 0, 'no match reached a shoot-out');
  // A server replay relies on this behaviour: a deliberate change of the constant means SIM_VERSION must be raised.
  assert.equal(words.digest('hex'), '310c7242ba575c3bafac7f50f1e34bf79f799df98b9a15051f7e61970701433b');
});

test('asking for the normal level gives the same words as not asking', () => {
  const s = newMatch(1, setup());
  while (s.phase !== 'end') {
    const inputs = [cpuInput(s, 0), cpuInput(s, 1)];
    assert.deepEqual([cpuInput(s, 0, true, NORMAL), cpuInput(s, 1, true, NORMAL)], inputs, `frame ${s.frame}`);
    step(s, inputs);
  }
});

test('hard outscores normal and normal outscores easy, whichever side they play', () => {
  // The same team on both sides; each seed is played twice with the levels swapped.
  const goals = (better: number, worse: number, seeds: number) => {
    const sum = [0, 0];
    for (let seed = 1; seed <= seeds; seed++) for (const side of [0, 1]) {
      const s = newMatch(seed, setup({ teams: [teamSetup(TEAMS[0]), teamSetup(TEAMS[0])], minutes: 5 }));
      const level = side ? [worse, better] : [better, worse];
      for (let i = 0; i < 40_000 && s.phase !== 'end'; i++) step(s, [cpuInput(s, 0, true, level[0]), cpuInput(s, 1, true, level[1])]);
      assert.equal(s.phase, 'end', `seed ${seed}, levels ${level}: the match never ended`);
      sum[0] += s.score[side];
      sum[1] += s.score[1 - side];
    }
    return sum;
  };
  for (const [better, worse, seeds] of [[2, NORMAL, 8], [NORMAL, 0, 6]]) {
    const [a, b] = goals(better, worse, seeds);
    assert.ok(a > b, `level ${better} v ${worse}: ${a}:${b}`);
  }
});

test('teams switch ends at half time', () => {
  const s = newMatch(3, setup());
  assert.deepEqual(s.sides, [-1, 1]);
  while (s.period === 0) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
  assert.deepEqual(s.sides, [1, -1]);
});

test('a level cup tie goes to extra time and a shootout with a winner', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = newMatch(seed, setup({ minutes: 1, extraTime: true, penalties: true }));
    let reachedEt = false;
    while (s.phase !== 'end') {
      step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      if (s.period === 2) reachedEt = true;
    }
    if (!s.so) continue; // decided earlier; try another seed
    assert.ok(reachedEt);
    assert.notEqual(s.so.goals[0], s.so.goals[1]);
    assert.equal(s.score[0], s.score[1]);
    return;
  }
  assert.fail('no seed reached a shootout');
});

test('ball crossing the line between the posts is a goal', () => {
  const s = newMatch(1, setup());
  s.phase = 'play';
  s.teams[1][0].x = 0; // keeper out of the way
  Object.assign(s.ball, { x: W / 2, y: M, z: 0, vx: 0, vy: -200, vz: 0 });
  for (let i = 0; i < 20; i++) step(s, [0, 0]);
  assert.deepEqual(s.score, [1, 0]);
});

test('the ball is out, or in the goal, only when the whole of it is over the outer edge of the line', () => {
  const at = (x: number, y: number) => {
    const s = newMatch(1, setup());
    s.phase = 'play';
    for (const p of s.teams.flat()) Object.assign(p, { x: M, y: H / 2 }); // nobody near the ball
    Object.assign(s.ball, { x, y, z: 0, vx: 0, vy: 0, vz: 0 });
    step(s, [0, 0]);
    return s.phase;
  };
  const edge = LINE_HALF + BALL_R; // still touching the line
  for (const [x, y] of [[-edge, H / 4], [W + edge, H / 4], [W / 4, -edge], [W / 4, H + edge], [W / 2, -edge], [W / 2, H + edge]]) assert.equal(at(x, y), 'play', `${x},${y}`);
  for (const [x, y] of [[-edge - 1, H / 4], [W + edge + 1, H / 4], [W / 4, -edge - 1], [W / 4, H + edge + 1]]) assert.equal(at(x, y), 'out', `${x},${y}`);
  for (const y of [-edge - 1, H + edge + 1]) assert.equal(at(W / 2, y), 'goal', `${y}`);
});

test('pause and substitution commands change state deterministically', () => {
  const s = newMatch(5, setup());
  const ball = { ...s.ball };
  step(s, [cmd(CMD_PAUSE), 0]);
  for (let i = 0; i < 100; i++) step(s, [0, 0]);
  assert.ok(s.paused);
  assert.deepEqual(s.ball, ball);
  step(s, [0, cmd(CMD_PAUSE)]);
  assert.ok(!s.paused);
  const benchPlayer = s.bench[0][0];
  step(s, [cmd(CMD_SUB, 4, benchPlayer), 0]);
  assert.equal(s.teams[0][4].n, benchPlayer);
  assert.equal(s.subsLeft[0], 4);
  assert.ok(!s.bench[0].includes(benchPlayer));
});

test('substitutions follow IFAB Law 3: 5 players, 3 stoppages, half-time free, +1 of each in extra time', () => {
  const s = newMatch(7, setup({ minutes: 5, extraTime: true }));
  // Like the game: pause, substitute, resume (the clock stands still in a pause).
  const sub = (...outs: number[]) => { throwIn(s); step(s, [cmd(CMD_PAUSE), 0]); for (const o of outs) step(s, [cmd(CMD_SUB, o, s.bench[0][0]), 0]); step(s, [cmd(CMD_PAUSE), 0]); };
  const play = (frames: number) => { for (let i = 0; i < frames && s.phase !== 'end'; i++) noSubs(s); };
  sub(2); // before kick-off: free
  assert.deepEqual([s.subsLeft[0], s.subWindows[0]], [4, 3]);
  play(600);
  sub(3, 4); // one stoppage, two players
  assert.deepEqual([s.subsLeft[0], s.subWindows[0]], [2, 2]);
  play(600); sub(5);
  play(600); sub(6);
  assert.deepEqual([s.subsLeft[0], s.subWindows[0]], [0, 0]);
  const before = s.teams[0][7].n;
  sub(7); // nothing left
  assert.equal(s.teams[0][7].n, before);

  // Windows run out before players do: a fourth stoppage is refused.
  const t = newMatch(8, setup({ minutes: 5 }));
  const subT = (out: number) => { throwIn(t); step(t, [cmd(CMD_PAUSE), 0]); step(t, [cmd(CMD_SUB, out, t.bench[0][0]), 0]); step(t, [cmd(CMD_PAUSE), 0]); };
  for (const out of [2, 3, 4]) { for (let i = 0; i < 600; i++) noSubs(t); subT(out); }
  assert.deepEqual([t.subsLeft[0], t.subWindows[0]], [2, 0]);
  for (let i = 0; i < 600; i++) noSubs(t);
  const n5 = t.teams[0][5].n;
  subT(5);
  assert.equal(t.teams[0][5].n, n5, 'no fourth stoppage');
  while (t.phase !== 'half' && t.phase !== 'end') noSubs(t);
  if (t.phase === 'half') { subT(5); assert.notEqual(t.teams[0][5].n, n5, 'half-time does not count'); }

  // Extra time: one more substitution and one more stoppage.
  while (s.period < 2 && s.phase !== 'end') play(60);
  if (s.period === 2) assert.deepEqual([s.subsLeft[0], s.subWindows[0]], [1, 1]);
});

/** Both teams played by the computer, which leaves the changes to the test. */
const noSubs = (s: State) => step(s, [cpuInput(s, 0, false), cpuInput(s, 1, false)]);
const toStoppage = (s: State) => { while (!stoppage(s)) noSubs(s); };
/** Puts the ball out of play now, if it is in play. */
const throwIn = (s: State) => {
  if (stoppage(s)) return;
  Object.assign(s.ball, { x: -M, y: H / 2, z: 0, vx: 0, vy: 0, vz: 0 });
  s.ownerTeam = s.ownerIdx = -1;
  noSubs(s);
};

/** A match in open play, and team 0's changes asked for there (each [slot, bench place]). */
function askedInPlay(seed: number, ...asks: [number, number][]) {
  const s = newMatch(seed, setup({ minutes: 5 }));
  while (stoppage(s)) noSubs(s);
  const pairs = asks.map(([slot, i]) => [slot, s.bench[0][i]]);
  for (const [slot, n] of pairs) step(s, [cmd(CMD_PAUSE), 0]), step(s, [cmd(CMD_SUB, slot, n), 0]), step(s, [cmd(CMD_PAUSE), 0]);
  return { s, pairs };
}

test('a change asked for in open play waits for the next stoppage; the waiting ones share a window', () => {
  const { s, pairs } = askedInPlay(7, [3, 0], [4, 1]);
  assert.ok(!stoppage(s));
  assert.deepEqual([s.pending![0], s.subsLeft[0]], [pairs, 5]);
  toStoppage(s);
  noSubs(s);
  assert.deepEqual([s.teams[0][3].n, s.teams[0][4].n], [pairs[0][1], pairs[1][1]]);
  assert.deepEqual([s.pending, s.subsLeft[0], s.subWindows[0]], [undefined, 3, 2]);
});

test('the same choice again takes a waiting change back', () => {
  const { s } = askedInPlay(7, [3, 0], [3, 0]);
  assert.deepEqual(s.pending![0], []);
  toStoppage(s);
  noSubs(s);
  assert.equal(s.subsLeft[0], 5);
});

test('a waiting change is dropped when the man is sent off meanwhile', () => {
  const { s, pairs: [[slot, n]] } = askedInPlay(7, [3, 0]);
  s.teams[0][slot].off = 1;
  toStoppage(s);
  noSubs(s);
  assert.deepEqual([s.pending, s.subsLeft[0], s.subWindows[0]], [undefined, 5, 3]);
  assert.ok(s.bench[0].includes(n));
});

test('waiting changes stay bounded under a flood of commands', () => {
  const { s } = askedInPlay(7);
  step(s, [cmd(CMD_PAUSE), 0]);
  for (let slot = 0; slot < 11; slot++) for (const n of s.bench[0]) step(s, [cmd(CMD_SUB, slot, n), 0]);
  const list = s.pending![0];
  assert.ok(list.length > 0 && list.length <= s.subsLeft[0], `${list.length}`);
  for (const k of [0, 1]) assert.equal(new Set(list.map((x) => x[k])).size, list.length);
});

test('no changes for the shoot-out, nor in the pause before it: waiting ones are dropped', () => {
  for (const [period, phase] of [[3, 'half'], [4, 'play']] as const) {
    const { s } = askedInPlay(7, [3, 0]);
    Object.assign(s, { period, phase });
    step(s, [cmd(CMD_SUB, 4, s.bench[0][1]), 0]);
    assert.deepEqual([s.pending, s.subsLeft[0]], [undefined, 5], `period ${period}`);
  }
});

test('a change still waiting at half-time is made then and takes no window', () => {
  const { s } = askedInPlay(7, [3, 0]);
  Object.assign(s, { phase: 'half', timer: 180 });
  noSubs(s);
  assert.deepEqual([s.subsLeft[0], s.subWindows[0]], [4, 3]);
});

test('the computer makes changes: at least one, at most 5 in 3 stoppages, never the keeper', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = newMatch(seed, setup({ minutes: 5 }));
    // Stoppages late in the game are luck: make sure of two.
    for (const late of [65, 80]) {
      while (minute(s) < late) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      throwIn(s);
    }
    while (s.phase !== 'end') step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
    for (const t of [0, 1]) {
      assert.ok(s.subsLeft[t] >= 1 && s.subsLeft[t] < 5, `seed ${seed}: ${s.subsLeft}`);
      assert.ok(s.subWindows[t] >= 0);
      assert.ok(!s.teams[t][0].subbed);
    }
  }
});

test('the computer makes no changes for a team the user manages', async () => {
  globalThis.addEventListener ??= () => {}; // audio.ts listens for the first touch as soon as it is imported
  const { MatchRun } = await import('../src/match.ts');
  const info = { names: ['A', 'B'], shorts: ['A', 'B'], players: [[], []] } as unknown as MatchRun['info'];
  const run = new MatchRun({ setup: setup({ minutes: 5 }), info, seed: 1, humans: [0, 0], manage: [0], autoReplay: false }, {} as never);
  while (minute(run.s) < 80) run.update(250);
  throwIn(run.s); // a late stoppage, so that there is one for certain
  while (run.s.phase !== 'end') run.update(250);
  assert.equal(run.s.subsLeft[0], 5);
  assert.ok(run.s.subsLeft[1] < 5);
});

test('a slide that takes the player instead of the ball in the box gives a penalty', () => {
  const s = newMatch(9, setup());
  s.phase = 'play';
  s.teams.flat().forEach((p) => { p.x = 0; p.y = 0; });
  const [att, def] = [s.teams[0][10], s.teams[1][3]];
  Object.assign(att, { x: W / 2, y: 8 * M, fx: 0, fy: -1000 }); // team 0 attacks y = 0; team 1's box
  s.ownerTeam = 0; s.ownerIdx = 10;
  Object.assign(def, { x: W / 2 + 300, y: 8 * M + 2 * M, fx: 0, fy: -1000, slide: 10, vx: 0, vy: -190 });
  for (let i = 0; i < 20 && s.phase === 'play'; i++) step(s, [0, 0]);
  assert.equal(s.restart?.type, 'penalty');
  assert.equal(s.stats.fouls[1], 1);
});

/** Team 1's man 3 slides towards y = 0 into man `i` of team 0 at (x, y); the ball is far off with team 0's man 10. */
function lateSlide(x: number, y: number, i = 9, meddle?: (s: State, victim: State['teams'][0][0], slider: State['teams'][0][0]) => void): State {
  const s = newMatch(9, setup());
  s.phase = 'play';
  s.teams.flat().forEach((p, n) => Object.assign(p, { x: M + n * M, y: 60 * M }));
  const [victim, slider] = [s.teams[0][i], s.teams[1][3]];
  Object.assign(s.teams[0][10], { x: 10 * M, y: 40 * M });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 5] });
  Object.assign(victim, { x, y });
  Object.assign(slider, { x, y: y + 450, fx: 0, fy: -1000, slide: 10, vx: 0, vy: -190 });
  meddle?.(s, victim, slider);
  step(s, [0, 0]);
  return s;
}

test('Law 12: a slide into a man without the ball is a foul where he stands', () => {
  const s = lateSlide(20 * M, 50 * M);
  assert.deepEqual(s.stats.fouls, [0, 1]);
  assert.deepEqual([s.restart?.type, s.restart?.team], ['free', 0]);
  assert.ok(Math.abs(s.restart!.x - 20 * M) < M && Math.abs(s.restart!.y - 50 * M) < M, 'not where the ball is');
  // Team 1 slides: in its own area (y = 0) a penalty, in team 0's area only a free kick.
  assert.deepEqual([lateSlide(W / 2, 8 * M).restart?.type, lateSlide(W / 2, 8 * M).restart?.team], ['penalty', 0]);
  const att = lateSlide(W / 2, H - 8 * M);
  assert.deepEqual([att.restart?.type, att.restart?.team], ['free', 0], 'team 1 is the attacker there: free kick to the defenders');
  // The area's lines belong to it (Law 1). The victim has the ball and no stick input, so he stays on the line.
  for (const [x, y] of [[W / 2, BOX_DEPTH], [W / 2 + BOX_HALF, 8 * M]]) {
    assert.equal(lateSlide(x, y, 9, (s, _, p) => { s.ownerIdx = s.lastIdx = 9; p.ta = -30; }).restart?.type, 'penalty', `on the line at ${x},${y}`);
  }
});

test('Law 12: no foul for hitting a man lying, sliding, sent off or behind, or after the slide has played the ball', () => {
  const cases: [string, Parameters<typeof lateSlide>[3]][] = [
    ['lying', (_, v) => { v.down = 20; }],
    ['sliding', (_, v) => { v.slide = 10; v.fx = 1000; }],
    ['sent off', (_, v) => { v.off = 1; }],
    ['behind', (_, v, p) => { v.y = p.y + 300; }],
    ['played', (s, _, p) => { s.ownerTeam = s.ownerIdx = -1; Object.assign(s.ball, { x: p.x, y: p.y - 200 }); p.slide = 12; }],
  ];
  for (const [name, meddle] of cases) {
    const s = lateSlide(20 * M, 50 * M, 9, meddle);
    for (let f = 0; f < 8; f++) step(s, [0, 0]);
    assert.deepEqual(s.stats.fouls, [0, 0], name);
  }
});

test('Law 12: a keeper is fouled by a slide with or without the ball in his hands; at his feet it can be won', () => {
  for (const holds of [false, true]) {
    const s = lateSlide(W / 2, H - 4 * M, 0, (s, k) => { if (holds) { s.ownerIdx = 0; s.lastIdx = 0; s.ball.x = k.x; s.ball.y = k.y - 360; } });
    assert.deepEqual([s.stats.fouls, s.restart?.type, s.restart?.team], [[0, 1], 'free', 0], `holds ${holds}`);
  }
  // At his feet: a slide that reaches the ball first is a tackle.
  let won = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = lateSlide(W / 2, H - 4 * M, 0, (s, k, p) => {
      s.rng = seed; s.ownerIdx = 0; s.noHands = true; p.ta = 10;
      s.ball.x = k.x; s.ball.y = k.y - 500; k.fy = -1000; p.y = k.y - 900; p.fy = 1000; p.vy = 190;
    });
    if (s.lastTouch === 1 && !s.stats.fouls[1]) won++;
  }
  assert.ok(won > 10, `${won}`);
});

/** Team 0's man 9 runs at team 1's goal (y = 0) with the ball, `y` from it, and is fouled; 200 random draws. */
function chances(y: number, meddle?: Parameters<typeof lateSlide>[3]): State[] {
  return [...Array(200).keys()].map((i) => lateSlide(W / 2, y, 9, (s, v, p) => {
    Object.assign(s, { rng: (i + 1) * 7919, ownerIdx: 9, lastIdx: 9 });
    v.fy = -1000; p.ta = -30; // a sure mistimed tackle
    Object.assign(s.ball, { x: v.x, y: v.y - 360 });
    meddle?.(s, v, p);
  }));
}
const reds = (all: State[]) => all.filter((s) => s.stats.red[1]).length;

test('Law 12: denying an obvious chance is a red outside the area, a yellow and a penalty inside it', () => {
  for (const s of chances(25 * M)) assert.deepEqual([s.stats.fouls[1], s.stats.red[1], s.stats.yellow[1], s.restart?.type], [1, 1, 0, 'free']);
  for (const s of chances(10 * M)) assert.deepEqual([s.stats.red[1], s.stats.yellow[1], s.restart?.type], [0, 1, 'penalty']);
  for (const s of chances(10 * M, (_s, _v, p) => { p.yel = 1; })) assert.deepEqual([s.stats.red[1], s.stats.yellow[1], s.restart?.type], [1, 1, 'penalty']);
});

test('Law 12: a covered man, a man in midfield or facing away, and a man without the ball are no obvious chance', () => {
  const cases: [string, State[]][] = [
    ['covered', chances(25 * M, (s) => { Object.assign(s.teams[1][2], { x: W / 2 + 3 * M, y: 15 * M }); })],
    ['midfield', chances(H / 2)],
    ['facing away', chances(25 * M, (_s, v) => { v.fy = 1000; })],
    ['off the ball', [...Array(200).keys()].map((i) => lateSlide(W / 2, 25 * M, 9, (s) => { s.rng = (i + 1) * 7919; }))],
  ];
  for (const [name, all] of cases) {
    assert.ok(all.every((s) => s.stats.fouls[1] === 1), name);
    assert.ok(reds(all) <= 4, `${name}: ${reds(all)} reds`);
  }
});

test('aftertouch: holding sideways after a kick curves the ball, pulling back lifts it', () => {
  const kickAndHold = (stick: number) => {
    const s = newMatch(11, setup());
    s.phase = 'play';
    s.teams.flat().forEach((p) => { p.x = 0; p.y = 0; });
    const p = s.teams[0][10];
    Object.assign(p, { x: W / 2, y: 60 * M, fx: 0, fy: -1000 });
    s.ownerTeam = 0; s.ownerIdx = 10; s.controlled[0] = 10;
    for (let i = 0; i < 12; i++) step(s, [16, 0]); // hold KICK
    step(s, [0, 0]); // release: shot up the pitch
    let maxZ = 0;
    for (let i = 0; i < 40; i++) { step(s, [stick, 0]); maxZ = Math.max(maxZ, s.ball.z); }
    return { x: s.ball.x, maxZ };
  };
  const straight = kickAndHold(0), left = kickAndHold(4), right = kickAndHold(8), back = kickAndHold(2);
  assert.ok(left.x < straight.x - M, `left ${left.x} vs ${straight.x}`);
  assert.ok(right.x > straight.x + M, `right ${right.x} vs ${straight.x}`);
  assert.ok(back.maxZ > straight.maxZ, `lift ${back.maxZ} vs ${straight.maxZ}`);
});

test('a ball kicked into touch rolls over the line, then is placed on it for the throw-in', () => {
  const s = newMatch(1, setup());
  while (s.phase !== 'play') step(s, [0, 0]);
  Object.assign(s.ball, { x: W + 300, y: 50 * M, z: 0, vx: 150, vy: 0, vz: 0 });
  s.ownerTeam = s.ownerIdx = -1; s.lastTouch = 0;
  step(s, [0, 0]);
  assert.equal(s.phase, 'out');
  assert.equal(s.restart!.type, 'throw');
  for (let i = 0; i < 10; i++) step(s, [0, 0]);
  assert.ok(s.ball.x > W + M, `still rolling beyond the touchline: ${s.ball.x - W}`);
  while (s.phase === 'out' && s.ball.x !== W) step(s, [0, 0]);
  assert.deepEqual([s.ball.x, s.ball.vx, s.phase], [W, 0, 'out']); // on the line, waiting for the taker
});

test('restarts do not loop: a 5-minute match lasts about 5 minutes', () => {
  // Throw-in takers used to stand outside the line with the ball, which went out again at once.
  for (let seed = 1; seed <= 8; seed++) {
    const s = newMatch(seed * 7919, { ...setup({ minutes: 5, pitch: seed % 7 }), teams: [teamSetup(TEAMS[300]), teamSetup(TEAMS[200 + seed])] });
    while (s.phase !== 'end' && s.frame < 60000) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
    assert.ok(s.frame < 5 * 3600 * 1.3, `seed ${seed}: ${(s.frame / 3600).toFixed(1)} min`);
  }
});

test('after a goal the ball stays inside the net', () => {
  for (const [vx, vz] of [[0, 0], [-160, 0], [160, 30], [90, 60]]) {
    const s = newMatch(1, setup());
    s.phase = 'play';
    s.teams[1][0].x = 0; s.teams[0][0].x = 0; // keepers out of the way
    Object.assign(s.ball, { x: W / 2, y: M, z: 0, vx, vy: -260, vz });
    for (let i = 0; i < 160 && (s.phase as State['phase']) !== 'kickoff'; i++) { // step() moves on
      step(s, [0, 0]);
      if ((s.phase as State['phase']) !== 'goal') continue;
      const b = s.ball;
      assert.ok(Math.abs(b.x - W / 2) <= 3748 && b.y >= -2 * M && b.z <= 2499, `vx ${vx}: ball at ${b.x - W / 2}, ${b.y}, ${b.z}`);
    }
    assert.equal(s.score[0] + s.score[1], 1, `vx ${vx}: a goal`);
  }
});

test('a keeper holding the ball never loses it straight to an opponent: he throws to a free mate or kicks it long', () => {
  let releases = 0;
  for (let seed = 1; seed <= 12; seed++) { // he gets it into his hands about once in three short matches
    const s = newMatch(seed, setup({ minutes: 3 }));
    while (s.phase !== 'end') {
      const held = s.ownerIdx === 0 && !s.noHands ? s.ownerTeam : -1; // in his hands
      step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      if (held >= 0 && !(s.ownerTeam === held && s.ownerIdx === 0) && s.phase === 'play') {
        releases++;
        assert.notEqual(s.ownerTeam, 1 - held, `seed ${seed} frame ${s.frame}: the ball went from the keeper's hands to an opponent`);
      }
    }
  }
  assert.ok(releases > 0, 'keepers did release the ball');
});

test('a shootout ends even if nobody presses anything (a penalty taker shoots by himself after 10 s)', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = newMatch(seed, setup({ minutes: 1, penalties: true }));
    while (s.phase !== 'end' && s.period !== 4) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
    if (s.phase === 'end') continue; // decided in normal time
    let f = 0;
    while ((s.phase as State['phase']) !== 'end' && f++ < 60_000) step(s, [0, 0]);
    assert.equal(s.phase, 'end', `seed ${seed}: shootout never finished`);
    assert.notEqual(s.so!.goals[0], s.so!.goals[1]);
    return;
  }
  assert.fail('no seed reached a shootout');
});

/** Steps with no input until the first kick-off is whistled. */
function whistled(seed: number, o: Partial<MatchSetup> = {}, held = 0): State {
  const s = newMatch(seed, setup(o));
  const inputs = [0, 0];
  inputs[s.kickoffTeam] = held;
  while (s.phase !== 'play') step(s, inputs);
  return s;
}
const run = (s: State, team: number, word: number, frames: number) => { for (let i = 0; i < frames; i++) step(s, team ? [0, word] : [word, 0]); };
const atCentre = (s: State, why: string) => assert.deepEqual([s.ball.x, s.ball.y, s.ball.vx, s.ball.vy, s.tick], [W / 2, H / 2, 0, 0, 0], why);

test('a kick-off taker who only runs cannot take the ball away', () => {
  const sticks = [UP, DOWN, LEFT, RIGHT, UP | LEFT, UP | RIGHT, DOWN | LEFT, DOWN | RIGHT];
  for (let seed = 1; seed <= 200; seed++) {
    const s = whistled(seed), t = s.kickoffTeam;
    const poss = [...s.stats.poss];
    run(s, t, sticks[seed % 8], 290);
    atCentre(s, `seed ${seed}`);
    assert.deepEqual(s.stats.poss, poss, `seed ${seed}: waiting is not possession`);
  }
});

test('at every restart the ball and clock stand until the kick, and the taker may not touch it again first', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 200; seed++) {
    const s = newMatch(seed, setup());
    let taker: { type: string; t: number; i: number; x: number; y: number; tick: number; kicked: boolean; cool: number } | null = null;
    let wide = seed % 20 !== 0; // shots wide are too rare to rely on: some matches are given one
    while (s.phase !== 'end') {
      if (!wide && s.phase === 'play' && !s.set && !s.pk && s.tick > 600) {
        const t = s.lastTouch, y = goalLine(s, 1 - t);
        Object.assign(s, { ownerTeam: -1, ownerIdx: -1 });
        Object.assign(s.ball, { x: W / 4, y: y ? y + M : -M, z: 0, vx: 0, vy: 0, vz: 0 });
        wide = true;
      }
      const before = s.phase, type = s.restart?.type ?? 'kickoff';
      step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      if ((before === 'kickoff' || before === 'out') && s.phase === 'play') {
        taker = { type, t: s.ownerTeam, i: s.ownerIdx, x: s.ball.x, y: s.ball.y, tick: s.tick, kicked: false, cool: 0 };
        continue;
      }
      if (!taker) continue;
      const where: string = `seed ${seed} frame ${s.frame} ${taker.type}`, t: number = taker.t, i: number = taker.i, p: State['teams'][number][number] = s.teams[t][i];
      if (s.phase !== 'play') { assert.ok(taker.kicked || p.cool > 0, `${where}: whistle before the kick`); taker = null; continue; }
      const owns = s.ownerTeam === t && s.ownerIdx === i;
      if (!taker.kicked) {
        if (owns) assert.deepEqual([s.ball.x, s.ball.y, s.tick], [taker.x, taker.y, taker.tick], `${where}: the ball or the clock moved`);
        else {
          assert.ok(p.cool > 0, `${where}: lost without a kick`);
          seen.add(taker.type);
          if (s.lastTouch !== t || s.lastIdx !== i) taker = null; // another player got it in the same tick
          else Object.assign(taker, { kicked: true, cool: p.cool });
        }
      } else if (s.lastTouch !== t || s.lastIdx !== i) taker = null; // another player: the taker is free again
      else {
        assert.ok(!owns && p.cool <= taker.cool, `${where}: second touch`);
        taker.cool = p.cool;
      }
    }
  }
  assert.deepEqual([...seen].sort(), ['corner', 'free', 'goalkick', 'kickoff', 'penalty', 'throw']);
});

test('without any input the taker passes after 5 s and the match still ends', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = whistled(seed, { minutes: 1 }), t = s.kickoffTeam;
    run(s, 0, 0, 299);
    atCentre(s, `seed ${seed}`);
    let f = 0;
    while (s.ownerTeam === t && s.lastIdx === s.controlled[t] && f++ < 5) step(s, [0, 0]);
    const taker = s.lastIdx;
    assert.ok(s.ownerTeam < 0, `seed ${seed}: passed`);
    for (f = 0; f < 300 && s.lastIdx === taker; f++) step(s, [0, 0]);
    assert.ok(s.lastTouch === t && s.lastIdx !== taker, `seed ${seed}: the pass reached a team-mate`);
    for (f = 0; (s.phase as State['phase']) !== 'end' && f < 60_000; f++) step(s, [0, 0]);
    assert.equal(s.phase, 'end', `seed ${seed}`);
  }
});

test('a button held since before the whistle does not kick; a fresh press does, also for a substitute', () => {
  const s = whistled(4, {}, KICK), t = s.kickoffTeam;
  run(s, t, KICK, 40);
  run(s, t, 0, 5);
  atCentre(s, 'held through the whistle');

  const slot = s.controlled[t], on = s.bench[t][0];
  run(s, t, cmd(CMD_PAUSE), 1);
  run(s, t, cmd(CMD_SUB, slot, on), 1);
  run(s, t, cmd(CMD_PAUSE), 1);
  run(s, t, 0, 1);
  assert.equal(s.teams[t][slot].n, on);
  assert.deepEqual([s.ownerTeam, s.ownerIdx], [t, slot]);
  atCentre(s, 'substituted while waiting');
  run(s, t, KICK, 5);
  run(s, t, 0, 1);
  assert.equal(s.ownerTeam, -1, 'kicked');
});

/** A throw-in just whistled: team 1 (it attacks y = H) takes it on the spot (x, y). */
function thrownIn(x: number, y: number, seed = 9): State {
  const s = newMatch(seed, setup());
  s.phase = 'out'; s.timer = 61; s.restart = { type: 'throw', team: 1, idx: 9, x, y };
  while ((s.phase as State['phase']) !== 'play') step(s, [0, 0]);
  return s;
}

/** Metres from the spot to where the thrown ball first lands (or crosses a line), with nobody there to take it. */
function landing(thrown: State, x: number, y: number): number {
  const s = structuredClone(thrown);
  s.teams.flat().forEach((p, i) => { if (i !== 11 + 9) p.off = 1; });
  for (let f = 0; f < 200 && s.ball.z > 0 && s.phase === 'play'; f++) step(s, [0, 0]);
  assert.ok(s.ball.z === 0 || s.phase !== 'play', 'landed');
  return Math.hypot(s.ball.x - x, s.ball.y - y) / M;
}

test('a throw-in is held above the head, flies from there and is shorter than 30 m', (t) => {
  const reach: Record<string, number[]> = {};
  for (const x of [0, W]) {
    for (const y of [M, 20 * M, H / 2, H - M]) {
      for (const how of ['short', 'long', 'cpu', 'auto']) {
        for (const stick of STICKS.slice(1)) {
          const s = thrownIn(x, y), where = `${how} ${x},${y} stick ${stick}`;
          const press = how === 'long' ? 40 : 3;
          let f = 0;
          for (; f < 600 && s.ownerTeam === 1; f++) {
            assert.deepEqual([s.phase, s.ball.x, s.ball.y], ['play', x, y], `${where}: waiting`);
            assert.ok(s.ball.z > 2000, `${where}: in his hands, at ${s.ball.z}`);
            const word = how === 'cpu' ? cpuInput(s, 1) : how === 'auto' ? (f < 10 ? stick : 0) : stick | (f >= 10 && f < 10 + press ? KICK : 0);
            step(s, [0, word]);
          }
          assert.ok(s.ownerTeam < 0 && s.ball.z > 2000 && s.ball.z < 2700, `${where}: thrown from the hands, at ${s.ball.z}`);
          assert.equal(s.stats.shots[1], 0, where);
          const d = landing(s, x, y);
          assert.ok(d <= (how === 'long' ? 30 : 21), `${where}: ${d.toFixed(1)} m`);
          (reach[how] ??= []).push(d);
        }
      }
    }
  }
  const mean = (a: number[]) => a.reduce((p, q) => p + q) / a.length;
  t.diagnostic(Object.entries(reach).map(([k, v]) => `${k} ${mean(v).toFixed(1)} m (max ${Math.max(...v).toFixed(1)})`).join(', '));
  assert.ok(mean(reach.long) > mean(reach.short) + 4, 'a longer press throws further');
});

test('no goal straight from a throw-in: a goal kick at the far end, a corner at his own; after a touch it counts', () => {
  for (const [line, vy, type] of [[H, 200, 'goalkick'], [0, -200, 'corner']] as const) {
    for (const toucher of [null, 0, 1]) {
      const s = thrownIn(0, H / 2);
      run(s, 1, KICK, 3);
      run(s, 1, 0, 1);
      assert.equal(s.ownerTeam, -1, 'thrown');
      s.teams[0][0].off = s.teams[1][0].off = 1; // keepers out of the way
      if (toucher !== null) {
        const p = s.teams[toucher][5];
        Object.assign(s.ball, { x: W / 4, y: H / 2, z: 0, vx: 0, vy: 0, vz: 0 });
        Object.assign(p, { x: W / 4, y: H / 2, cool: 0, down: 0 });
        step(s, [0, 0]);
        assert.deepEqual([s.ownerTeam, s.ownerIdx], [toucher, 5]);
        s.ownerTeam = s.ownerIdx = -1; p.cool = 60;
      }
      Object.assign(s.ball, { x: W / 2, y: line + Math.sign(vy) * 200, z: 0, vx: 0, vy, vz: 0 });
      step(s, [0, 0]);
      const where = `line ${line} toucher ${toucher}`;
      if (toucher === null) assert.deepEqual([s.phase, s.restart?.type, s.restart?.team, s.score], ['out', type, 0, [0, 0]], where);
      else assert.deepEqual([s.phase, s.score[0] + s.score[1]], ['goal', 1], where);
    }
  }
});

test('at a throw-in a team-mate takes the ball down instead of heading it back into touch; an opponent may head it', () => {
  for (const team of [1, 0]) {
    const s = thrownIn(0, H / 2);
    run(s, 1, KICK, 3);
    run(s, 1, 0, 1);
    s.teams.flat().forEach((p, i) => { if (i !== 11 + 9) p.off = 1; });
    const p = s.teams[team][5];
    Object.assign(s.ball, { x: W / 4, y: H / 2, z: 1500, vx: 150, vy: 0, vz: 0 });
    Object.assign(p, { off: 0, x: W / 4 + 150, y: H / 2, cool: 0, down: 0 });
    step(s, [0, 0]);
    assert.deepEqual([s.lastTouch, s.lastIdx, s.ownerTeam], [team, 5, team === 1 ? 1 : -1]);
  }
});

test('a throw-in or corner cannot be sent off the pitch over the line it was taken from', () => {
  const sticks = [UP, DOWN, LEFT, RIGHT, UP | LEFT, UP | RIGHT, DOWN | LEFT, DOWN | RIGHT];
  // Ball about to cross: both touchlines, then all four corners (the defending team touched it last).
  const exits = [
    { x: -300, vx: -150, lastTouch: 0 }, { x: W + 300, vx: 150, lastTouch: 1 },
    { x: M, y: -300, vy: -150, lastTouch: 1 }, { x: W - M, y: -300, vy: -150, lastTouch: 1 },
    { x: M, y: H + 300, vy: 150, lastTouch: 0 }, { x: W - M, y: H + 300, vy: 150, lastTouch: 0 },
  ];
  const kickers: (number | 'cpu' | 'auto')[] = ['cpu', 'auto', ...sticks];
  for (let seed = 1; seed <= 30; seed++) {
    for (const { lastTouch, ...exit } of exits) {
      const out = newMatch(seed, setup({ pitch: seed % 7 }));
      out.phase = 'play'; out.lastTouch = lastTouch;
      Object.assign(out.ball, { y: (5 + ((seed * 17) % 95)) * M, vx: 0, vy: 0, ...exit });
      step(out, [0, 0]);
      while (out.phase !== 'play') step(out, [0, 0]);
      const t = out.ownerTeam, i = out.ownerIdx, spot = { ...out.ball };
      for (const kicker of kickers) {
        for (const press of typeof kicker === 'number' ? [3, 30] : [0]) {
          const s = structuredClone(out);
          for (let f = 0; f < 700; f++) {
            const stick = typeof kicker === 'number' ? kicker : sticks[seed % 8];
            // A human holds the stick through the kick and after it, which also bends the ball.
            const word = kicker === 'cpu' ? cpuInput(s, t) : kicker === 'auto' ? (f < 10 ? stick : 0) : f < 60 ? stick | (f >= 10 && f < 10 + press ? KICK : 0) : 0;
            step(s, t ? [0, word] : [word, 0]);
            if (s.lastTouch !== t || s.lastIdx !== i) break; // another player touched it
            const b = s.ball, where = `seed ${seed} spot ${spot.x},${spot.y} kicker ${kicker} press ${press} frame ${f}: ball ${b.x},${b.y}`;
            if (spot.x === 0) assert.ok(b.x >= 0, where);
            if (spot.x === W) assert.ok(b.x <= W, where);
            if (spot.y === 0) assert.ok(b.y >= 0, where);
            if (spot.y === H) assert.ok(b.y <= H, where);
          }
        }
      }
    }
  }
});

type Spot = NonNullable<State['set']>;
type Pos = { x: number; y: number };

const inArea = (s: State, team: number, p: Pos) => Math.abs(p.x - W / 2) <= BOX_HALF && Math.abs(p.y - (s.sides[team] === -1 ? H : 0)) <= BOX_DEPTH;

/** What the Laws ask of every man while a restart waits: the offenders, empty when all is well. */
function offenders(s: State, r: Spot): string[] {
  const bad: string[] = [], opp = 1 - r.team;
  const apart = (p: Pos, d: number) => (p.x - r.x) ** 2 + (p.y - r.y) ** 2 >= d * d;
  s.teams.forEach((team, t) => team.forEach((p, i) => {
    if (p.off || (t === r.team && (i === r.idx || (r.type !== 'kickoff' && r.type !== 'penalty')))) return;
    const ownHalf = (s.sides[t] === -1 ? p.y - H / 2 : H / 2 - p.y) >= 0;
    const onOwnLine = Math.abs(p.y - (s.sides[t] === -1 ? H : 0)) <= M / 4 && Math.abs(p.x - W / 2) <= GOAL_HALF;
    const goalY = s.sides[opp] === -1 ? H : 0; // the goal the taker attacks
    const ok = r.type === 'penalty'
      ? (t === opp && i === 0 ? onOwnLine : !inArea(s, opp, p) && Math.abs(p.y - goalY) > PEN_SPOT && apart(p, CIRCLE_R))
      : r.type === 'kickoff' ? ownHalf && (t !== opp || apart(p, CIRCLE_R))
      : r.type === 'throw' ? apart(p, 2 * M)
      : r.type === 'corner' ? apart(p, CIRCLE_R + M)
      : r.type === 'goalkick' ? !inArea(s, r.team, p)
      : (onOwnLine || apart(p, CIRCLE_R)) && !(inArea(s, r.team, r) && inArea(s, r.team, p));
    if (!ok) bad.push(`team ${t} player ${i} at ${p.x},${p.y}, ball ${r.x},${r.y}`);
  }));
  return bad;
}

const onPitch = (p: Pos) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
/** A man running towards a line needs a few steps to stop: that is no push. */
const nearPitch = (p: Pos) => p.x >= -M / 2 && p.x <= W + M / 2 && p.y >= -M / 2 && p.y <= H + M / 2;

/** Steps a dead or waiting ball once: nobody may jump, and nobody but the taker may be pushed off the pitch. */
function stepChecked(s: State, inputs: number[], where: string, human?: number): void {
  const before = s.teams.map((team) => team.map((p) => ({ x: p.x, y: p.y }))), phase = s.phase, waiting = s.phase === 'play' && s.set && !s.set.taken;
  step(s, inputs);
  if (!(phase === 'out' || waiting) || (waiting && !(s.set && !s.set.taken))) return; // kicked: everybody is free
  const late = phase === 'out' && s.phase === 'play' && s.timer <= -3 * 60; // the cap: put on the edge
  s.teams.forEach((team, t) => team.forEach((p, i) => {
    if (p.off) return;
    if (s.set?.team === t && s.set.idx === i) { // the taker walks to the ball as well
      if (phase === 'out' && s.phase === 'play' && !late) assert.ok(Math.hypot(p.x - before[t][i].x, p.y - before[t][i].y) <= M + 361, `${where}: the taker jumped to the ball`);
      return;
    }
    const b = before[t][i], run = (88 + p.sp * 5) * 1.25; // held at the edge, the push adds a little to his step
    if (!late) assert.ok((p.x - b.x) ** 2 + (p.y - b.y) ** 2 <= run * run, `${where}: team ${t} player ${i} jumped ${b.x},${b.y} > ${p.x},${p.y}`);
    if (onPitch(b) && !(t === 0 && i === human)) assert.ok(nearPitch(p), `${where}: team ${t} player ${i} pushed off the pitch`);
  }));
}

test('while a restart waits and at the kick everybody stands at a legal distance', (t) => {
  const seen: Record<string, number> = {};
  for (let seed = 1; seed <= 100; seed++) {
    const s = newMatch(seed, setup());
    while (s.phase !== 'end') {
      const where = `seed ${seed} frame ${s.frame}`;
      stepChecked(s, [cpuInput(s, 0), cpuInput(s, 1)], where);
      const r = s.set;
      if (s.phase !== 'play' || !r || r.taken) continue;
      if (!r.wait) seen[r.type] = (seen[r.type] ?? 0) + 1; // wait 0: the whistle
      assert.deepEqual(offenders(s, r), [], `${where} ${r.type}`);
    }
  }
  t.diagnostic(JSON.stringify(seen));
  // Goal kicks and corners are too rare here to count on; the test with SPOTS below whistles them by hand.
  for (const type of ['kickoff', 'free', 'throw']) assert.ok(seen[type] > 0, type);
});

/** A restart whistled by hand, with the opponents of the taking team (1 takes, attacking y = H) put where `at` says. */
function placed(type: Spot['type'] & ('free' | 'corner' | 'throw' | 'goalkick'), x: number, y: number, at: (i: number) => [number, number], down = 0): State {
  const s = newMatch(9, setup());
  s.phase = 'out'; s.timer = 61; s.restart = { type, team: 1, idx: 9, x, y };
  s.teams[0].forEach((p, i) => { const [px, py] = at(i); Object.assign(p, { x: px, y: py, down }); });
  return s;
}

const SPOTS: [Spot['type'] & ('free' | 'corner' | 'throw' | 'goalkick'), number, number][] = [
  ['free', W / 2, H - 6 * M], ['free', W / 2 + 7 * M, H - 2 * M], ['free', M, H - M], // close to the goal attacked
  ['free', W / 2, 8 * M], ['free', W / 2 - BOX_HALF + M, BOX_DEPTH - M], ['free', W / 2, M], // in the taker's own area
  ['free', M, M], ['free', W / 2, H / 2],
  ['corner', 0, H], ['corner', W, H], ['throw', 0, M], ['throw', W, H / 2], ['throw', 0, H], ['goalkick', W / 2, 5632],
];

test('men on the ball, against the lines, in a corner or lying down all get to a legal spot', () => {
  for (const [type, x, y] of SPOTS) {
    const inward = (v: number, max: number) => Math.max(0, Math.min(max, v));
    const places: ((i: number) => [number, number])[] = [
      () => [x, y], // on the ball's spot
      (i) => [inward(x + ((i % 3) - 1) * M, W), inward(y + ((i % 4) - 2) * M, H)], // round it, squeezed against the lines
      (i) => [x < W / 2 ? 0 : W, inward(y + (i - 5) * M, H)], // on the touchline
      (i) => [inward(x + (i - 5) * M, W), y < H / 2 ? 0 : H], // on the goal line
    ];
    for (const [n, at] of places.entries()) {
      for (const [down, men] of [[0, 11], [24, 11], [0, 3]]) {
        const s = placed(type, x, y, at, down), where = `${type} ${x},${y} places ${n} down ${down} men ${men}`;
        s.teams[0].slice(men).forEach((p) => { p.off = 1; });
        for (let f = 0; f < 400 && s.phase === 'out'; f++) stepChecked(s, [0, 0], where);
        assert.equal(s.phase, 'play', where);
        assert.deepEqual(offenders(s, s.set!), [], where);
        for (let f = 0; f < 120; f++) stepChecked(s, [0, 0], where);
        assert.deepEqual(offenders(s, s.set!), [], `${where}, 2 s later`);
      }
    }
  }
});

test('a human opponent running at the ball stops at the edge; after the kick he is free', () => {
  for (const [type, x, y] of SPOTS) {
    const s = placed(type, x, y, (i) => [(10 + i * 4) * M, H / 2]);
    for (let f = 0; f < 400 && s.phase === 'out'; f++) stepChecked(s, [0, 0], type);
    for (let f = 0; f < 280; f++) {
      const p = s.teams[0][s.controlled[0]];
      stepChecked(s, [(p.x < x ? RIGHT : p.x > x ? LEFT : 0) | (p.y < y ? DOWN : p.y > y ? UP : 0), 0], `${type} ${x},${y}`, s.controlled[0]);
      assert.deepEqual(offenders(s, s.set!), [], `${type} ${x},${y} frame ${f}`);
    }
  }
  const s = placed('throw', W, H / 2, () => [W / 2, H / 2]);
  while (s.phase === 'out') step(s, [0, 0]);
  run(s, 1, KICK, 3);
  run(s, 1, 0, 1);
  assert.equal(s.ownerTeam, -1);
  Object.assign(s.teams[0][s.controlled[0]], { x: W - M, y: H / 2 });
  step(s, [0, 0]);
  assert.ok(Math.abs(s.teams[0][s.controlled[0]].x - (W - M)) < M / 2, 'not pushed away any more');
});

const STICKS = [0, UP, DOWN, LEFT, RIGHT, UP | LEFT, UP | RIGHT, DOWN | LEFT, DOWN | RIGHT];
/** The goal line a team defends. */
const goalLine = (s: State, t: number) => (s.sides[t] === -1 ? H : 0);
const endOfPeriod = (s: State) => [s.regTicks / 2, s.regTicks, s.regTicks + s.regTicks / 6, s.regTicks + s.regTicks / 3][s.period];

/** A penalty for `team`, everybody strewn about first: in the box, behind the goal line, on the spot. */
function penaltyFor(seed: number, team: number, period = 0, tick?: number): State {
  const s = newMatch(seed, setup({ pitch: 4 }));
  s.period = period; s.sides = period % 2 ? [1, -1] : [-1, 1];
  if (tick !== undefined) s.tick = endOfPeriod(s) - tick;
  const gy = goalLine(s, 1 - team), y = Math.abs(gy - PEN_SPOT);
  s.teams.flat().forEach((p, i) => {
    const n = seed * 31 + i * 17;
    Object.assign(p, { x: W / 2 + ((n % 41) - 20) * M, y: Math.abs(gy - ((n * 7) % 24) * M) });
    if (i % 9 === seed % 9) Object.assign(p, { x: W / 2, y });
  });
  s.phase = 'out'; s.timer = 90; s.restart = { type: 'penalty', team, idx: 1 + (seed % 10), x: W / 2, y };
  return s;
}

/** Walks up to the whistle. */
function whistle(s: State): State {
  for (let f = 0; f < 600 && s.phase === 'out'; f++) stepChecked(s, [0, 0], `frame ${f}`);
  assert.equal(s.phase, 'play');
  return s;
}

/** The taker holds `stick` and KICK for `press` frames, then lets KICK go: returns when the ball has left. */
function shoot(s: State, stick: number, press = 14): State {
  const t = s.pk!.team;
  run(s, t, stick, 2);
  run(s, t, stick | KICK, press);
  run(s, t, stick, 1);
  assert.equal(s.ownerTeam, -1, 'kicked');
  return s;
}

test('at a penalty all but the taker and the keeper are out of the area, behind the spot and 9.15 m away; the keeper is on his line', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const s = whistle(penaltyFor(seed, seed % 2, (seed >> 1) % 2));
    for (let f = 0; f < 200; f++) {
      assert.deepEqual(offenders(s, s.set!), [], `seed ${seed} frame ${f}`);
      // Both humans lean on their sticks: neither may walk in, the taker only aims.
      stepChecked(s, [STICKS[seed % 9], STICKS[(seed + 3 + (f >> 5)) % 9]], `seed ${seed}`, s.controlled[0]);
    }
  }
});

test('a half and a match never end while a penalty waits or is in play', () => {
  const outcomes = new Set<string>();
  for (let seed = 1; seed <= 100; seed++) {
    for (const [period, left] of [[0, 1], [1, 1], [2, 1], [3, 1], [1, 20]]) {
      const s = penaltyFor(seed, (seed + period) % 2, period, left), t = s.restart!.team, where = `seed ${seed} period ${period}`;
      whistle(s);
      const idx = s.pk!.idx;
      shoot(s, STICKS[seed % 9], seed % 2 ? 3 : 14 + (seed % 30));
      for (let f = 0; f < 900 && s.phase !== 'half' && s.phase !== 'end'; f++) {
        step(s, [0, 0]);
        assert.ok(s.phase !== 'kickoff' && s.phase !== 'out', `${where}: ${s.phase} after time`);
        if (s.phase === 'play') assert.ok(s.penaltyKick || s.tick < endOfPeriod(s), `${where} frame ${f}: play goes on after the penalty`);
      }
      assert.ok(s.phase === 'half' || s.phase === 'end', `${where}: ${s.phase}`);
      assert.equal(s.tick, endOfPeriod(s), where);
      assert.equal(s.restart, null, `${where}: a restart left over from the penalty`); // it would hold up the break and a shoot-out
      outcomes.add(s.stats.goals.length ? 'goal' : s.lastIdx === 0 && s.lastTouch !== t ? 'keeper' : 'other');
    }
  }
  assert.equal(outcomes.size, 3, [...outcomes].join());
});

test('a penalty always goes forward, whatever the stick says', () => {
  for (let seed = 1; seed <= 100; seed++) {
    for (const team of [0, 1]) {
      for (const [n, kicker] of [...STICKS, 'cpu', 'auto'].entries()) {
        const s = whistle(penaltyFor(seed, team, (seed + n) % 2)), dir = s.sides[team], idx = s.pk!.idx, spot = s.ball.y;
        for (let f = 0; f < 700 && s.phase === 'play'; f++) {
          const word = kicker === 'cpu' ? cpuInput(s, team) : kicker === 'auto' ? 0 : (kicker as number) | (f > 1 && f < 2 + (seed % 2 ? 2 : 20) ? KICK : 0);
          step(s, team ? [0, word] : [word, 0]);
          if (s.lastTouch !== team || s.lastIdx !== idx || s.frameHit !== undefined) break; // off the frame it may come back
          assert.ok((s.ball.y - spot) * dir >= 0, `seed ${seed} team ${team} ${kicker} frame ${f}: ball behind the spot`);
          if (s.ownerTeam < 0 && f < 40) assert.ok(s.ball.vy * dir > 0 || s.phase !== 'play', `seed ${seed} ${kicker}: not forward`);
        }
      }
    }
  }
});

/** A kicked penalty, both keepers out of the way, the ball then rolling at the goal from the spot. */
function slowPenalty(seed: number): [State, number] {
  const team = seed % 2, s = shoot(whistle(penaltyFor(seed, team, (seed >> 1) % 2)), 0);
  s.teams.forEach((all, t) => all.forEach((p, i) => { if (i && (t !== team || i !== s.lastIdx)) p.off = 1; })); // nobody in the way
  s.teams[0][0].x = s.teams[1][0].x = 0;
  Object.assign(s.ball, { x: W / 2, z: 0, vx: 0, vy: s.sides[team] * (250 + (seed % 20)), vz: 0 });
  return [s, team];
}
const scoreIt = (s: State) => { for (let f = 0; f < 200 && s.phase === 'play'; f++) step(s, [0, 0]); return s.stats.goals[0]; };

test('a penalty goal counts as a penalty however late, and off the keeper; a rebound by another player does not', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const [s, team] = slowPenalty(seed), idx = s.lastIdx, n = s.teams[team][idx].n;
    const off = structuredClone(s), rebound = structuredClone(s);
    const goal = scoreIt(s);
    assert.ok(s.pk === null && s.phase === 'goal', `seed ${seed}: slower than the 30 frames`);
    assert.deepEqual([goal.t, goal.n, goal.pen, goal.og], [team, n, 1, 0], `seed ${seed}`);
    off.lastTouch = 1 - team; off.lastIdx = 0;
    const g = scoreIt(off);
    assert.deepEqual([g.t, g.n, g.pen, g.og], [team, n, 1, 0], `seed ${seed}: off the keeper`);
    rebound.lastIdx = idx === 9 ? 8 : 9;
    assert.equal(scoreIt(rebound).pen, 0, `seed ${seed}: rebound`);
  }
});

test('a keeper never puts the ball into his own net: a shot off him is the shooter\'s, a held ball stays out', () => {
  let parried = 0, held = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const s = newMatch(seed, setup({ pitch: seed % 7 })), k = s.teams[0][0], shooter = s.teams[1][10];
    s.phase = 'play'; s.teams.flat().forEach((p) => Object.assign(p, { x: 2 * M, y: H / 2 }));
    // The keeper stands by his line facing his own net as the shot arrives.
    Object.assign(k, { x: W / 2, y: H - 200 - (seed % 7) * 20, fx: 0, fy: 1000 });
    Object.assign(s.ball, { x: W / 2 + ((seed % 9) - 4) * 100, y: k.y - 700, z: 0, vx: 0, vy: seed % 2 ? 420 : 260, vz: 0 });
    s.lastTouch = 1; s.lastIdx = 10;
    step(s, [0, 0]);
    if (s.lastTouch !== 0) continue; // beaten
    if (s.ownerTeam === 0) {
      held++;
      for (let f = 0; f < 120; f++) {
        if (s.ownerTeam === 0 && s.ownerIdx === 0) Object.assign(k, { fx: 0, fy: 1000, ay: 300, y: Math.min(H, k.y + 100) }); // carried at the net
        step(s, [0, 0]);
        assert.deepEqual([s.score, s.stats.corners], [[0, 0], [0, 0]], `seed ${seed} frame ${f}`);
      }
    } else {
      parried++;
      Object.assign(s.ball, { x: W / 2, y: H - M, z: 0, vx: 0, vy: 300, vz: 0 }); // and it still goes in
      k.x = 0;
      for (let f = 0; f < 30 && s.phase === 'play'; f++) step(s, [0, 0]);
      const g = s.stats.goals[0];
      assert.deepEqual([g.t, g.n, g.og], [1, shooter.n, 0], `seed ${seed}`);
    }
  }
  assert.ok(parried > 10 && held > 10, `parried ${parried}, held ${held}`);
  // The throw never goes back towards his own goal, whoever is free there.
  for (let seed = 1; seed <= 100; seed++) {
    const s = newMatch(seed, setup()), k = s.teams[0][0];
    s.phase = 'play'; s.teams.flat().forEach((p) => Object.assign(p, { x: 2 * M, y: 10 * M }));
    Object.assign(k, { x: W / 2, y: H - 12 * M });
    Object.assign(s.teams[0][3], { x: W / 2 + ((seed % 21) - 10) * M, y: H - M }); // the only mate in range, behind him
    s.ownerTeam = 0; s.ownerIdx = 0; s.lastTouch = 0; s.lastIdx = 0; s.keeperHold = 55;
    step(s, [0, 0]);
    assert.ok(s.ownerTeam < 0 && s.ball.vy < 0, `seed ${seed}: thrown at his own goal`);
  }
});

test('after the kick the taker stays off the ball and the others run in', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const s = shoot(whistle(penaltyFor(seed, seed % 2)), STICKS[seed % 9]), t = s.lastTouch, i = s.lastIdx;
    const before = s.teams.map((team) => team.map((p) => p.x + ':' + p.y));
    for (let f = 0; f < 90 && s.phase === 'play'; f++) {
      step(s, [0, 0]);
      if (s.lastTouch !== t || s.lastIdx !== i) break;
      assert.ok(s.ownerTeam < 0, `seed ${seed}: the taker played it again`);
    }
    assert.ok(s.teams.some((team, tt) => team.some((p, ii) => ii > 0 && (tt !== t || ii !== i) && p.x + ':' + p.y !== before[tt][ii])), `seed ${seed}: nobody moved`);
  }
});

test('a keeper does not throw to a mate beside him who is running back towards their goal', () => {
  const s = newMatch(1, setup()), k = s.teams[0][0], mate = s.teams[0][3];
  s.phase = 'play'; s.teams.flat().forEach((p) => Object.assign(p, { x: 2 * M, y: 10 * M }));
  Object.assign(k, { x: W / 2, y: H - M });
  s.ownerTeam = 0; s.ownerIdx = 0; s.lastTouch = 0; s.lastIdx = 0; s.keeperHold = 55;
  Object.assign(mate, { x: W / 2 + 8 * M, y: H - M - 200, ax: 0, ay: 110 });
  step(s, [0, 0]);
  assert.equal(s.ownerTeam, -1, 'released');
  assert.ok(s.ball.vy < 0, `towards his own net: ${s.ball.vy}`);
});

test('the automatic pass waits for a kick being charged, but not for ever', () => {
  const s = whistled(4), t = s.kickoffTeam;
  run(s, t, 0, 285);
  run(s, t, KICK, 40);
  atCentre(s, 'still charging');
  run(s, t, 0, 1);
  assert.equal(s.ownerTeam, -1, 'his own kick');
  const h = whistled(4);
  run(h, t, 0, 200);
  run(h, t, KICK, 170);
  assert.ok(h.set === null || h.set!.taken, 'a button held for ever does not stop the match');
});

test('PASS tapped at the kick-off without the stick goes to a team-mate, not to the opponents', () => {
  let mates = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const s = whistled(seed), t = s.kickoffTeam;
    run(s, t, KICK, 3);
    run(s, t, 0, 1);
    assert.ok(s.ownerTeam < 0, `seed ${seed}: kicked`);
    for (let f = 0; f < 300 && s.ownerTeam < 0 && s.phase === 'play'; f++) step(s, [0, 0]);
    if (s.ownerTeam === t) mates++;
  }
  assert.ok(mates >= 45, `${mates} of 50 to a team-mate`);
});

test('a free kick on the centre spot can be kicked without touching the stick', () => {
  const s = placed('free', W / 2, H / 2, () => [2 * M, H / 2]);
  while (s.phase !== 'play') step(s, [0, 0]);
  run(s, 1, KICK, 3);
  run(s, 1, 0, 1);
  assert.ok(s.ball.vx || s.ball.vy, 'the ball moves');
});

test('shoot-out: the kick goes forward, the keeper is on his line and the others stay in the middle', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const s = newMatch(seed, setup({ penalties: true }));
    Object.assign(s, { period: 3, phase: 'half', timer: 1 });
    step(s, [0, 0]);
    for (let n = 0; n < 4 && s.phase !== 'end'; n++) {
      while (s.phase !== 'play') step(s, [0, 0]);
      const t = s.pk!.team, idx = s.pk!.idx, k = s.teams[1 - t][0], spot = s.ball.y, stick = STICKS[(seed + n) % 9];
      const others = () => s.teams.flatMap((team, tt) => team.filter((_, i) => !(tt === t && i === idx) && !(tt !== t && i === 0)));
      assert.ok(others().every((p) => Math.abs(p.y - H / 2) < 10 * M), `seed ${seed}: in the middle`);
      const stood = JSON.stringify(others().map((p) => [p.x, p.y]));
      assert.deepEqual([k.x, k.y], [W / 2, 0], `seed ${seed}: keeper on the line`);
      for (let f = 0; f < 400 && s.phase === 'play'; f++) {
        const word = stick | (f > 1 && f < 16 ? KICK : 0);
        step(s, [word, word]);
        if (s.phase !== 'play') break;
        if (s.pk && !s.pk.kicked) assert.deepEqual([k.x, k.y], [W / 2, 0], `seed ${seed}: keeper left the line`);
        if (s.lastTouch === t && s.frameHit === undefined) assert.ok(s.ball.y <= spot, `seed ${seed} stick ${stick}: backwards`); // off the frame it may come back
        assert.equal(JSON.stringify(others().map((p) => [p.x, p.y])), stood, `seed ${seed}: somebody ran in`);
      }
    }
  }
});

/** Plays on until a keeper is the taker. */
function keepersKick(s: State) {
  for (let n = 0; s.pk!.idx && n < 25; n++) nextKick(s);
  assert.equal(s.pk!.idx, 0, 'the keeper never kicks');
}

/** A shoot-out with `off` men of team 1 sent off before it. */
function shootout(seed: number, off = 0): State {
  const s = newMatch(seed, setup({ penalties: true }));
  for (let i = 1; i <= off; i++) Object.assign(s.teams[1][i], { off: 1, x: -4 * M });
  Object.assign(s, { period: 3, phase: 'half', timer: 1 });
  step(s, [0, 0]);
  return s;
}

/** Plays on to the next penalty, level all the time so that it never ends. */
function nextKick(s: State) {
  while (s.phase !== 'goal') step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
  s.so!.goals = [0, 0];
  while ((s.phase as State['phase']) !== 'shootout') step(s, [0, 0]);
}

test('shoot-out order (Law 10): equal numbers, best shooters first, everybody before anybody kicks again', () => {
  for (const off of [0, 1, 4]) {
    const s = shootout(3, off), n = 11 - off, takers: number[][] = [[], []];
    while (takers[0].length < 2 * n || takers[1].length < 2 * n) {
      takers[s.pk!.team].push(s.pk!.idx);
      nextKick(s);
    }
    for (const t of [0, 1]) {
      const round = takers[t].slice(0, n), sh = (i: number) => s.teams[t][i].sh;
      const eligible = s.teams[t].map((_, i) => i).filter((i) => !s.teams[t][i].off).sort((a, b) => sh(b) - sh(a) || a - b);
      assert.equal(new Set(round).size, n, `${off} off, team ${t}: ${round}`);
      assert.ok(round.includes(0), 'the keeper kicks too');
      assert.deepEqual(takers[t].slice(n, 2 * n), round, 'the same order again');
      assert.deepEqual(round, eligible.filter((i) => round.includes(i)), 'best shooters first');
      for (const i of eligible) if (!round.includes(i)) assert.ok(round.every((j) => !j || sh(j) >= sh(i)), 'the weakest are left out');
    }
  }
});

test('shoot-out: a keeper takes his kick like any other man, by stick and button or by the computer', () => {
  for (const human of [true, false]) {
    let scored = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = shootout(seed);
      keepersKick(s);
      const t = s.pk!.team, stick = UP | [LEFT, RIGHT, 0][seed % 3];
      for (let f = 0; s.phase !== 'goal'; f++) {
        const own = human ? stick | (f > 70 && f < 90 ? KICK : 0) : cpuInput(s, t);
        step(s, t ? [0, own] : [own, 0]);
        assert.ok(s.ownerTeam !== t || s.ownerIdx === 0 && !s.pk?.kicked, `seed ${seed}: he has his own kick back`);
      }
      scored += s.so!.goals[t];
    }
    assert.ok(scored > 0, `${human ? 'human' : 'computer'}: no keeper scored`);
  }
});

test('shoot-out: a keeper taking a kick does not block the ball that comes back to him', () => {
  const s = shootout(3);
  keepersKick(s);
  const t = s.pk!.team, k = s.teams[t][0];
  while (!s.pk!.kicked) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
  // Off the other keeper and straight back at him.
  s.set = null;
  Object.assign(s, { lastTouch: 1 - t, lastIdx: 0 });
  Object.assign(s.ball, { x: k.x, y: k.y - 300, z: 0, vx: 0, vy: 200, vz: 0 });
  step(s, [0, 0]);
  assert.deepEqual([s.lastTouch, s.ball.vy > 0], [1 - t, true]);
});

test('the fifth red card ends the match 0:3; four do not, and a worse score stands', () => {
  const sentOff = (seed: number, gone: number, score: [number, number]) => {
    const s = newMatch(seed, setup({ penalties: true, extraTime: true })), slider = s.teams[0][9], victim = s.teams[1][5];
    s.phase = 'play'; s.score = score;
    for (let i = 1; i <= gone; i++) Object.assign(s.teams[0][i], { off: 1, x: -4 * M });
    s.teams.flat().forEach((p) => { if (!p.off) Object.assign(p, { x: 2 * M, y: H / 2, yel: 1 }); });
    Object.assign(victim, { x: W / 2, y: H / 2, fx: 0, fy: -1000 });
    s.ownerTeam = 1; s.ownerIdx = 5; s.lastTouch = 1; s.lastIdx = 5;
    Object.assign(slider, { x: W / 2, y: H / 2 + 450, slide: 10, fx: 0, fy: 1000 }); // behind him, not at the ball
    step(s, [0, 0]);
    return s.stats.red[0] ? s : null;
  };
  const cards = (gone: number, score: [number, number]) => [...Array(200).keys()].map((i) => sentOff(i + 1, gone, [...score])).filter((s) => s !== null);
  const fifth = cards(4, [2, 1]), fourth = cards(3, [2, 1]), worse = cards(4, [0, 5]);
  assert.ok(fifth.length > 3 && fourth.length > 3 && worse.length > 3, `${fifth.length} ${fourth.length} ${worse.length} red cards`);
  for (const s of fifth) {
    assert.deepEqual([s.phase, s.score], ['end', [0, 3]]);
    for (let f = 0; f < 600; f++) step(s, [0, 0]);
    assert.deepEqual([s.phase, s.score], ['end', [0, 3]], 'and stays ended');
  }
  for (const s of fourth) assert.deepEqual([s.phase, s.score], ['out', [2, 1]]);
  for (const s of worse) assert.deepEqual([s.phase, s.score], ['end', [0, 5]]);
});

/** Team 0 defends y = H: its keeper 4 m out, mate 3 at (x, y) facing (fx, fy), everybody else far away. */
function keeperScene(seed: number, x: number, y: number, fx: number, fy: number) {
  const s = newMatch(seed, setup()), k = s.teams[0][0], mate = s.teams[0][3];
  s.phase = 'play'; s.teams.flat().forEach((p) => Object.assign(p, { x: M, y: 10 * M }));
  Object.assign(k, { x: W / 2, y: H - 4 * M });
  Object.assign(mate, { x, y, fx, fy });
  s.controlled = [3, 10]; s.lastTouch = 0; s.lastIdx = 3;
  return { s, k, mate, opp: s.teams[1][10] };
}

/** Mate 3 kicks it (or throws it in) and the ball travels until the keeper has it. */
function toKeeper(seed: number, thrown = false, meddle?: (s: State) => void) {
  const scene = thrown ? keeperScene(seed, 0, H - 2 * M, 1000, 0) : keeperScene(seed, W / 2, H - 16 * M, 0, 1000);
  const { s, k, mate } = scene;
  if (thrown) {
    Object.assign(k, { x: 24 * M });
    s.ownerTeam = 0; s.ownerIdx = 3; s.set = { type: 'throw', team: 0, idx: 3, x: 0, y: mate.y, wait: 0, taken: 0 };
  } else {
    s.ownerTeam = 0; s.ownerIdx = 3; Object.assign(s.ball, { x: mate.x, y: mate.y + 360 });
  }
  for (let f = 0; f < (thrown ? 40 : 10); f++) step(s, [KICK, 0]); // held: a long throw, a firm kick that hands would only parry
  step(s, [0, 0]);
  assert.ok(s.ownerTeam < 0, `seed ${seed}: kicked`);
  meddle?.(s);
  for (let f = 0; f < 150 && !(s.ownerTeam === 0 && s.ownerIdx === 0); f++) step(s, [0, 0]);
  assert.deepEqual([s.ownerTeam, s.ownerIdx], [0, 0], `seed ${seed}: the keeper has it`);
  return scene;
}

test('a PASS tapped towards the own keeper reaches him: he comes out for a ball that stops short', () => {
  for (const away of [12, 20, 28]) for (let seed = 1; seed <= 10; seed++) {
    const { s, mate } = keeperScene(seed, W / 2, H - away * M, 0, 1000);
    Object.assign(s, { ownerTeam: 0, ownerIdx: 3 }); Object.assign(s.ball, { x: mate.x, y: mate.y + 360 });
    step(s, [KICK, 0]); step(s, [0, 0]);
    for (const p of s.teams.flat()) if (p !== s.teams[0][0]) p.down = 9999; // nobody else fetches it
    for (let f = 0; f < 400 && s.ownerTeam < 0; f++) step(s, [0, 0]);
    assert.deepEqual([s.ownerTeam, s.ownerIdx], [0, 0], `from ${away} m, seed ${seed}`);
  }
});

/** Opponent `p` slides at the keeper's ball from the pitch side; returns who owns it afterwards. */
function slideAtKeeper(s: State, p: State['teams'][0][0]) {
  Object.assign(p, { x: s.ball.x, y: s.ball.y - 400, fx: 0, fy: 1000, slide: 10, down: 0, cool: 0, ta: 10 });
  step(s, [0, 0]);
  return s.ownerTeam === 0 && s.ownerIdx === 0 ? 'keeper' : s.lastTouch === 1 ? 'opponent' : 'foul';
}

/** Ticks until the keeper lets go, an opponent `away` from him (not yet at the ball). */
function ticksToRelease(s: State, opp: State['teams'][0][0], away: number) {
  Object.assign(opp, { x: s.teams[0][0].x + away, y: s.teams[0][0].y });
  let f = 0;
  while (s.ownerIdx === 0 && f < 100) { step(s, [0, 0]); f++; }
  return f;
}

test('Law 12: a kicked pass or a throw-in from a team-mate is played with the feet and can be won', () => {
  for (const thrown of [false, true]) {
    let won = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { s, opp } = toKeeper(seed, thrown);
      assert.ok(s.noHands, `thrown ${thrown} seed ${seed}: in his hands`);
      if (slideAtKeeper(s, opp) === 'opponent') won++;
    }
    assert.ok(won > 0, `thrown ${thrown}: never won`);
    let challenged = 0; // on his feet, no slide
    for (let seed = 1; seed <= 20; seed++) {
      const { s, opp } = toKeeper(seed, thrown);
      Object.assign(opp, { x: s.ball.x, y: s.ball.y - 300, down: 0, cool: 0 });
      for (let f = 0; f < 8 && s.ownerTeam === 0; f++) step(s, [0, 0]);
      if (s.ownerTeam === 1) challenged++;
    }
    assert.ok(challenged > 0, `thrown ${thrown}: no standing challenge`);
    const pressed = toKeeper(1, thrown), alone = toKeeper(1, thrown);
    assert.ok(ticksToRelease(pressed.s, pressed.opp, 4 * M) < 15);
    const t = ticksToRelease(alone.s, alone.opp, 30 * M);
    assert.ok(t > 15 && t < 55, `${t}`);
    assert.ok(alone.s.ball.vy < 0, 'away from his goal');
  }
  // The computer's forward tackles him for it; in his hands it leaves him alone.
  const { s, opp } = toKeeper(1);
  s.controlled[1] = 10; Object.assign(opp, { x: s.ball.x, y: s.ball.y - M });
  const tackles = () => [...Array(500).keys()].some((f) => cpuInput({ ...s, frame: f }, 1) & KICK);
  assert.ok(tackles());
  s.noHands = false;
  assert.ok(!tackles());
});

test('Law 12: after a header, a tackle off a team-mate or an opponent\'s touch the keeper uses his hands', () => {
  const header = keeperScene(1, W / 2, H - 12 * M, 0, 1000), tackle = keeperScene(2, W / 2, H - 10 * M, 0, 1000);
  Object.assign(header.s.ball, { x: header.mate.x, y: header.mate.y, z: 1500 });
  Object.assign(tackle.s.ball, { x: tackle.mate.x, y: tackle.mate.y + 300 });
  tackle.mate.slide = 10;
  for (const s of [header.s, tackle.s]) {
    s.lastTouch = 1; s.lastIdx = 10; s.noHands = true; // an opponent's kick before the team-mate's touch
    for (let f = 0; f < 150 && s.ownerIdx !== 0; f++) step(s, [0, 0]);
  }
  // An opponent touches the pass on its way: a toe to it, still going at the keeper.
  const touched = toKeeper(3, false, (s) => Object.assign(s.teams[1][10], { x: s.ball.x, y: s.ball.y + 200, fx: 0, fy: 1000, slide: 3 }));
  for (const { s, opp } of [header, tackle, touched]) {
    assert.deepEqual([s.ownerTeam, s.ownerIdx, s.noHands], [0, 0, false]);
    assert.notEqual(slideAtKeeper(s, opp), 'opponent', 'never won from his hands');
  }
});

test('Law 12: after releasing it the keeper does not take it in his hands again before another touch', () => {
  for (const feet of [false, true]) {
    const { s, k } = feet ? toKeeper(1) : keeperScene(1, M, M, 0, 1000);
    if (!feet) { s.ownerTeam = 0; s.ownerIdx = 0; s.lastIdx = 0; }
    s.keeperHold = 55;
    step(s, [0, 0]);
    assert.equal(s.ownerTeam, -1, 'released');
    assert.equal(s.release > 0, !feet, `opponents wait only for a release from his hands, feet ${feet}`);
    Object.assign(s.ball, { x: k.x, y: k.y - 500, z: 0, vx: 0, vy: 0, vz: 0 });
    k.cool = 0;
    step(s, [0, 0]);
    assert.deepEqual([s.ownerIdx, s.noHands], [0, true], `from his ${feet ? 'feet' : 'hands'}`);
  }
});

test('Law 12: a keeper with the ball at his feet never plays it towards his own goal', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const { s, k } = keeperScene(seed, W / 2 + ((seed % 21) - 10) * M, H - M, 0, 1000); // the only mate in range, behind him
    Object.assign(k, { y: H - 12 * M });
    s.ownerTeam = 0; s.ownerIdx = 0; s.lastIdx = 0; s.noHands = true;
    for (let f = 0; f < 40 && s.ownerIdx === 0; f++) step(s, [0, 0]);
    assert.ok(s.ownerTeam < 0 && s.ball.vy < 0, `seed ${seed}: not cleared away from his goal`);
  }
});

/** Team 0 (attacking y = 0) has the ball at (W/2, H/2) with man 5; the opponents stand still, their line 30 m out. */
function attack(): State {
  const s = newMatch(1, setup());
  s.phase = 'play';
  s.teams[1].forEach((p, i) => Object.assign(p, { x: (4 + 6 * i) * M, y: i ? 30 * M : M, down: 10000 }));
  s.teams[0].forEach((p, i) => Object.assign(p, { x: (4 + 6 * i) * M, y: H - 20 * M }));
  Object.assign(s.teams[0][5], { x: W / 2, y: H / 2, fx: 0, fy: -1000 });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 5, lastTouch: 0, lastIdx: 5 });
  return s;
}

test('offside position (Law 11): level is onside, and nobody is offside in his own half', () => {
  const s = attack();
  Object.assign(s.ball, { y: H / 2 });
  assert.equal(offsideLine(s, 0), 30 * M); // the second-last opponent, the keeper being the last
  s.teams[1][1].off = 1;
  s.teams[1].slice(2).forEach((p) => (p.y = H - 30 * M)); // now only the keeper is in their half
  assert.equal(offsideLine(s, 0), H / 2);
  s.teams[1][2].y = 30 * M;
  Object.assign(s.teams[0][9], { y: 30 * M });
  Object.assign(s.teams[0][10], { y: 30 * M - M });
  for (const i of [9, 10]) s.teams[0][i].down = 2; // where they are when the bits are taken
  step(s, [0, 0]);
  assert.equal(s.offside, 1 << 10);
});

test('a forward caught offside goes back onside; after the kick one who was onside runs on, the other does not', () => {
  const s = attack();
  s.tactics = structuredClone(s.tactics); // the built-in tactics are shared by every test
  for (const i of [9, 10]) s.tactics[0][s.tactic[0]][i] = [s.tactics[0][s.tactic[0]][i][0], 950];
  Object.assign(s.teams[0][10], { y: 20 * M });
  for (let i = 0; i < 300; i++) step(s, [0, 0]);
  assert.equal(s.ownerIdx, 5);
  for (const i of [9, 10]) assert.ok(s.teams[0][i].y >= offsideLine(s, 0), `${i}: ${s.teams[0][i].y}`);

  s.teams[0][10].y = 20 * M; // caught out again as the ball is played
  step(s, [0, 0]);
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1 });
  Object.assign(s.ball, { vx: 0, vy: 0 });
  s.teams[0][9].y = 31 * M; // was just onside when it was played
  // Men 5 and 6 are the two who go for the ball, and they cannot take it for now: it stays loose.
  Object.assign(s.teams[0][5], { cool: 100 });
  Object.assign(s.teams[0][6], { x: W / 2 + 2 * M, y: H / 2, cool: 100 });
  for (let i = 0; i < 60; i++) step(s, [0, 0]);
  assert.equal(s.ownerTeam, -1);
  assert.ok(s.teams[0][9].y < offsideLine(s, 0), `onside man held back at ${s.teams[0][9].y}`);
  assert.ok(s.teams[0][10].y > 20 * M + 4 * M, `offside man stayed at ${s.teams[0][10].y}`);
});

test('forwards of a very attacking tactic hold the offside line: few stand offside when a team-mate kicks', () => {
  let kicks = 0, flagged = 0, calls = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const s = newMatch(seed, structuredClone(setup({ minutes: 4 })));
    for (const tac of s.tactics[0]) for (const i of [7, 8, 9, 10]) tac[i] = [tac[i][0], 950];
    while (s.phase !== 'end') {
      const [t, i] = [s.ownerTeam, s.ownerIdx];
      step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      if (t !== 0 || !i || s.phase !== 'play' || s.ownerTeam >= 0 || s.lastTouch !== 0 || s.lastIdx !== i) continue; // not a kick of team 0
      kicks++;
      for (let j = 1; j < 11; j++) if (j !== s.controlled[0] && s.offside! & (1 << j)) flagged++;
    }
    calls += s.stats.offsides?.[0] ?? 0;
  }
  assert.ok(calls <= 4, `${calls} offsides in 4 matches`);
  assert.ok(flagged < kicks * 0.8, `${flagged} men offside at ${kicks} kicks`);
});

/**
 * Team 0 attacks y = 0, its man 6 holds the ball at `from`, man 10 stands at `to`; the second-last
 * opponent is at `line`. Everybody else lies out of the way. One frame judges who is offside.
 */
function offsideScene({ from = 40 * M, to = 20 * M, line = 30 * M, restart = '' as '' | 'throw' | 'corner' | 'goalkick' | 'free', pk = false } = {}): State {
  const s = newMatch(1, setup());
  s.phase = 'play';
  s.teams.forEach((team, t) => team.forEach((p, i) => Object.assign(p, { x: M + i * M, y: (t ? 70 : 80) * M, down: 9999 })));
  Object.assign(s.teams[1][0], { x: W / 2, y: M, down: 0 });
  Object.assign(s.teams[1][1], { x: W - 5 * M, y: line, down: 0 });
  Object.assign(s.teams[0][6], { x: W / 2, y: from, fx: 0, fy: -1000, down: 0 });
  Object.assign(s.teams[0][10], { x: W / 2, y: to, down: 0 });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 6, lastTouch: 0, lastIdx: 6, controlled: [6, 1] });
  if (restart) s.set = { type: restart, team: 0, idx: 6, x: W / 2, y: from, wait: 0, taken: 0 };
  if (pk) s.pk = { team: 0, idx: 6, kicked: 0, t: 0, dive: 0, wait: 0 };
  step(s, [0, 0]);
  return s;
}

/** The ball comes loose at a man's feet and one frame passes. */
function ballTo(s: State, t: number, i: number) {
  if (s.set) s.set.taken = 1;
  const p = s.teams[t][i];
  p.down = 0;
  s.ownerTeam = s.ownerIdx = -1;
  Object.assign(s.ball, { x: p.x, y: p.y, z: 0, vx: 0, vy: 0, vz: 0 });
  step(s, [0, 0]);
}

test('offside (Law 11): a passed ball to a man beyond the line is an offence; level, own half and no touch are not', () => {
  const s = offsideScene({ from: 32 * M });
  step(s, [KICK, 0]);
  step(s, [0, 0]);
  assert.equal(s.passTo, 10);
  ballTo(s, 0, 10);
  assert.equal(s.event, 'offside');
  assert.deepEqual(s.stats.offsides, [1, 0]);

  for (const o of [{ to: 30 * M }, { from: 80 * M, to: 60 * M, line: 90 * M }]) {
    const ok = offsideScene(o);
    ballTo(ok, 0, 10);
    assert.deepEqual([ok.phase, ok.ownerIdx], ['play', 10], JSON.stringify(o));
  }
  const idle = offsideScene();
  for (let i = 0; i < 5; i++) step(idle, [0, 0]);
  assert.equal(idle.phase, 'play'); // standing there is no offence
});

test('offside: none straight from a throw-in, a corner or a goal kick, or at a penalty; a free kick counts', () => {
  for (const o of [{ restart: 'throw' as const }, { restart: 'corner' as const }, { restart: 'goalkick' as const }, { pk: true }]) {
    const s = offsideScene(o);
    ballTo(s, 0, 10);
    assert.equal(s.ownerIdx, 10, JSON.stringify(o));
  }
  const s = offsideScene({ restart: 'free' });
  ballTo(s, 0, 10);
  assert.equal(s.event, 'offside');
});

test('offside: a keeper\'s block leaves the judgement standing, an opponent who controls the ball ends it', () => {
  const s = offsideScene();
  s.teams[1][0].cool = 30; // recovering: the shot just bounces off him
  s.ownerTeam = s.ownerIdx = -1;
  Object.assign(s.ball, { x: W / 2, y: M + 300, z: 0, vx: 0, vy: -200, vz: 0 });
  step(s, [0, 0]);
  assert.deepEqual([s.lastTouch, s.lastIdx, s.ownerTeam], [1, 0, -1]);
  ballTo(s, 0, 10);
  assert.equal(s.event, 'offside');

  const c = offsideScene();
  ballTo(c, 1, 1);
  assert.equal(c.ownerTeam, 1);
  ballTo(c, 0, 10);
  assert.deepEqual([c.phase, c.ownerTeam, c.ownerIdx], ['play', 0, 10]);
});

test('offside: an indirect free kick to the defenders where he played it; no goal straight from it', () => {
  const restart = () => {
    const s = offsideScene(), at = s.teams[0][10].y; // where he meets the ball
    ballTo(s, 0, 10);
    assert.deepEqual([s.restart?.type, s.restart?.team, s.restart?.indirect, s.restart?.x, s.restart?.y], ['free', 1, true, W / 2, at]);
    while (s.phase === 'out') step(s, [0, 0]);
    assert.ok(s.set?.indirect);
    return s;
  };
  /** The loose ball crosses the line of team 0's goal. */
  const intoGoal = (s: State) => {
    s.ownerTeam = s.ownerIdx = -1;
    s.set && (s.set.taken = 1);
    for (const p of s.teams[0]) p.x = M;
    Object.assign(s.ball, { x: W / 2, y: H + LINE_HALF + BALL_R + 1, z: 0, vx: 0, vy: 0, vz: 0 });
    step(s, [0, 0]);
  };
  const straight = restart();
  intoGoal(straight);
  assert.deepEqual([straight.score, straight.restart?.type, straight.restart?.team], [[0, 0], 'goalkick', 0]);

  const touched = restart();
  touched.ownerTeam = touched.ownerIdx = -1;
  touched.set!.taken = 1;
  touched.lastIdx = touched.set!.idx === 9 ? 8 : 9; // a team-mate has touched it
  Object.assign(touched.ball, { x: W / 4, y: H / 4, vx: 0, vy: 0 });
  step(touched, [0, 0]);
  intoGoal(touched);
  assert.deepEqual(touched.score, [0, 1]);
});

test('the computer passes an indirect free kick close to goal instead of shooting', () => {
  const shots = (indirect: boolean) => {
    const s = offsideScene();
    Object.assign(s.teams[0][6], { x: W / 2, y: 14 * M });
    s.set = { type: 'free', team: 0, idx: 6, x: W / 2, y: 14 * M, wait: 0, taken: 0, indirect };
    for (let i = 0; i < 100 && s.ownerTeam === 0; i++) step(s, [cpuInput(s, 0), 0]);
    assert.equal(s.ownerTeam, -1); // kicked
    return s.stats.shots[0];
  };
  assert.deepEqual([shots(false), shots(true)], [1, 0]);
});

test('offside men are left out: the pass goes to the onside man in the aim, and he takes a ball both can reach', () => {
  const s = offsideScene();
  Object.assign(s.teams[0][9], { x: W / 2 + 4 * M, y: 31 * M, down: 0 });
  step(s, [KICK, 0]);
  step(s, [0, 0]);
  assert.ok(s.ball.vx > 0, `passed straight on, vx ${s.ball.vx}`);

  const near = offsideScene();
  Object.assign(near.teams[0][9], { x: W / 2 + 3 * M, y: 20 * M, down: 0 }); // from the side: head-on they would dodge each other
  Object.assign(near.teams[1][1], { y: 22 * M }); // a new line does not undo the judgement
  ballTo(near, 0, 10);
  for (let i = 0; i < 90 && near.phase === 'play' && near.ownerTeam < 0; i++) step(near, [LEFT, 0]); // the stick is his
  assert.deepEqual([near.phase, near.ownerTeam, near.ownerIdx], ['play', 0, 9]);
});

test('offside: the stick follows a pass aimed at a man offside, but never moves to one the ball only passes by', () => {
  const aimed = offsideScene({ from: 32 * M });
  step(aimed, [KICK, 0]);
  for (let i = 0; i < 60 && aimed.phase === 'play' && aimed.controlled[0] !== 10; i++) step(aimed, [0, 0]);
  assert.equal(aimed.controlled[0], 10);

  const by = offsideScene({ from: 32 * M });
  const mate = by.teams[0][9]; // onside, further from the ball than the man offside
  Object.assign(mate, { x: W / 2 + 10 * M, y: 31 * M, down: 0 });
  by.ownerTeam = by.ownerIdx = -1; by.teams[0][6].down = 9999;
  Object.assign(by.ball, { x: W / 2 + 2 * M, y: 22 * M, z: 0, vx: 0, vy: 0, vz: 0 });
  for (let i = 0; i < 40; i++) step(by, [0, 0]); // he has to get going first
  assert.equal(by.controlled[0], 9);
});

test('Law 12: a slide into a man without the ball is not whistled while his side\'s shot is going in', () => {
  const shot = (x: number) => lateSlide(20 * M, 50 * M, 9, (s) => {
    s.ownerTeam = s.ownerIdx = -1;
    Object.assign(s.ball, { x, y: 10 * M, z: 0, vx: 0, vy: -250 });
  });
  const on = shot(W / 2);
  for (let f = 0; f < 90 && on.phase === 'play'; f++) step(on, [0, 0]);
  assert.deepEqual([on.stats.fouls, on.score], [[0, 0], [1, 0]]);
  assert.deepEqual(shot(W / 2 + 10 * M).stats.fouls, [0, 1], 'going wide');
});

test('advantage (Law 5): a man taken down as his side shoots gets the foul after all when no goal comes', () => {
  // Fouled at (x, y), the ball flying at the goal from 10 m.
  const after = (x: number, y: number, meddle: (s: State) => void) => {
    const s = lateSlide(x, y, 9, (s) => {
      s.ownerTeam = s.ownerIdx = -1;
      Object.assign(s.ball, { x: W / 2, y: 10 * M, z: 0, vx: 0, vy: -250, vz: 0 });
      meddle(s);
    });
    assert.deepEqual([s.phase, s.stats.fouls], ['play', [0, 0]], 'no whistle yet');
    for (let f = 0; f < 120 && s.phase === 'play'; f++) step(s, [0, 0]);
    return [s.score, s.stats.fouls, s.restart?.type, s.restart?.team, s.adv];
  };
  const saved = (s: State) => { Object.assign(s.teams[1][0], { x: W / 2, y: 2 * M, gk: 40 }); }; // sure hands
  const over = (s: State) => { Object.assign(s.ball, { z: 6 * M, vz: 60 }); };
  for (const [name, meddle] of Object.entries({ saved, over })) {
    assert.deepEqual(after(20 * M, 50 * M, meddle), [[0, 0], [0, 1], 'free', 0, null], name);
    assert.deepEqual(after(W / 2 - 12 * M, 14 * M, meddle), [[0, 0], [0, 1], 'penalty', 0, null], `${name}, in the area`);
  }
  // A ball that will stop on the way is no advantage: the whistle goes at once.
  const short = lateSlide(20 * M, 50 * M, 9, (s) => {
    s.ownerTeam = s.ownerIdx = -1;
    Object.assign(s.ball, { x: W / 2, y: 10 * M, z: 0, vx: 0, vy: -125, vz: 0 });
  });
  assert.deepEqual(short.stats.fouls, [0, 1]);
  // From a throw-in no goal counts, so there is no advantage to wait for.
  const thrown = lateSlide(20 * M, 50 * M, 9, (s) => {
    s.ownerTeam = s.ownerIdx = -1; s.set = { type: 'throw', team: 0, idx: 10, x: 0, y: 10 * M, wait: 0, taken: 1 };
    Object.assign(s.ball, { x: W / 2, y: 10 * M, z: 0, vx: 0, vy: -250 });
  });
  assert.deepEqual(thrown.stats.fouls, [0, 1]);
});

test('offside: a man the pass was not aimed at lets a shot go past him', () => {
  const past = (passTo: number) => {
    const s = offsideScene({ to: 8 * M });
    s.teams[1][0].off = 1; // no keeper
    s.ownerTeam = s.ownerIdx = -1; s.passTo = passTo; s.teams[0][6].down = 9999;
    Object.assign(s.ball, { x: W / 2, y: 8 * M, z: 0, vx: 0, vy: -250 });
    for (let f = 0; f < 90 && s.phase === 'play'; f++) step(s, [0, 0]);
    return s.event;
  };
  assert.deepEqual([past(-1), past(10)], ['goal', 'offside']);
});

test('a ball wholly over a line is not saved', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = newMatch(seed, setup());
    s.phase = 'play'; s.release = 5; s.lastTouch = 0; s.lastIdx = 10;
    Object.assign(s.teams[1][0], { x: W / 2, y: 200, cool: 0 });
    Object.assign(s.ball, { x: W / 2, y: -LINE_HALF - BALL_R - 1, z: 0, vx: 0, vy: 0, vz: 0 });
    step(s, [0, 0]);
    assert.deepEqual([s.phase, s.score, s.release], ['goal', [1, 0], 4], `seed ${seed}`);
  }
});

test('offside: the stick leaves a man offside when a team-mate plays the ball, also after a parry of a pass to him', () => {
  const loose = (passTo: number) => {
    const s = offsideScene();
    s.ownerTeam = s.ownerIdx = -1; s.passTo = passTo; s.controlled[0] = 10;
    Object.assign(s.ball, { x: W / 2, y: 20 * M + 600, z: 0, vx: 0, vy: 0, vz: 0 });
    s.teams[0][10].cool = 30;
    step(s, [0, 0]);
    return s.controlled[0];
  };
  assert.notEqual(loose(-1), 10); // headed or tackled on: nobody was aimed at
  assert.equal(loose(10), 10);

  const s = offsideScene();
  s.teams[1][0].cool = 30; // recovering: the ball just bounces off him
  s.ownerTeam = s.ownerIdx = -1; s.passTo = 10; s.controlled[0] = 10;
  Object.assign(s.ball, { x: W / 2, y: M + 300, z: 0, vx: 0, vy: -200, vz: 0 });
  step(s, [0, 0]);
  assert.equal(s.passTo, -1);
  step(s, [0, 0]);
  assert.notEqual(s.controlled[0], 10);
});

test('offside: only a penalty not yet kicked is exempt, not the play after it', () => {
  assert.equal(offsideScene({ pk: true }).offside, 0);
  const s = offsideScene();
  s.pk = { team: 0, idx: 6, kicked: 1, t: 0, dive: 0, wait: 0 };
  step(s, [0, 0]);
  assert.equal(s.offside, 1 << 10);
});

test('computer shoot-outs end on every pitch: the shot reaches the goal also on mud', () => {
  for (let pitch = 0; pitch < 7; pitch++) {
    let goals = 0, taken = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = newMatch(seed * 7919, setup({ pitch, penalties: true }));
      Object.assign(s, { period: 3, phase: 'half', timer: 2 });
      for (let f = 0; f < 30000 && s.phase !== 'end'; f++) step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      assert.equal(s.phase, 'end', `pitch ${pitch} seed ${seed}`);
      goals += s.so!.goals[0] + s.so!.goals[1]; taken += s.so!.taken[0] + s.so!.taken[1];
    }
    assert.ok(goals > taken / 2, `pitch ${pitch}: ${goals} of ${taken}`);
  }
});

/** A match in open play with nobody near the ball, which is then `ball`. */
function loose(ball: Partial<Ball>, pitch = 4): State {
  const s = newMatch(1, setup({ pitch }));
  s.phase = 'play';
  for (const p of s.teams.flat()) Object.assign(p, { off: 1 });
  Object.assign(s.ball, { x: W / 2, y: H / 2, z: 0, vx: 0, vy: 0, vz: 0, ...ball });
  return s;
}
/** Exact velocity of the ball, remainders included. */
const vel = (b: Ball) => [b.vx + (b.vxf ?? 0) / 256, b.vy + (b.vyf ?? 0) / 256];

test('a ball in the air loses 0.2% a tick at any speed and keeps its direction', () => {
  for (const [vx, vy] of [[400, 0], [0, -40], [30, 40], [-7, 300], [-200, -90]]) {
    const s = loose({ x: W / 2, y: H / 2, z: 100 * M, vx, vy });
    for (let i = 0; i < 100; i++) step(s, [0, 0]);
    const [ax, ay] = vel(s.ball), kept = Math.hypot(ax, ay) / Math.hypot(vx, vy);
    assert.ok(Math.abs(1 - kept / 0.998 ** 100) < 0.02, `${vx},${vy}: kept ${kept}`);
    assert.ok(Math.abs(ax * vy - ay * vx) / Math.hypot(ax, ay) / Math.hypot(vx, vy) < 0.01, `${vx},${vy}: turned to ${ax},${ay}`);
  }
});

/** Rolls a ball from the left touchline area at 15 m/s; returns its speed each tick until it stops. */
function rolled(pitch: number) {
  const s = loose({ x: M, y: H / 2, vx: 256 }, pitch), speeds = [256];
  while (s.phase === 'play' && (s.ball.vx || s.ball.vy)) { step(s, [0, 0]); speeds.push(Math.hypot(...vel(s.ball))); }
  return { metres: (s.ball.x - M) / M, speeds };
}

test('a ball rolls to a stop with a steady loss of speed: 25-30 m from 15 m/s on a normal pitch, surfaces in order', () => {
  const runs = [0, 1, 2, 3, 4, 5, 6].map(rolled), m = runs.map((r) => r.metres);
  assert.ok(m[4] >= 25 && m[4] <= 30, `normal: ${m[4]} m`);
  // frozen, wet, hard, dry, normal, soft, muddy
  [0, 2, 6, 5, 4, 3, 1].forEach((p, i, order) => assert.ok(!i || m[p] < m[order[i - 1]], `${m}`));
  assert.ok(m[0] < 65 && m[1] > 10, `${m}`);
  for (const [p, { speeds }] of runs.entries()) {
    const losses = speeds.slice(1).map((v, i) => speeds[i] - v), a = losses[0];
    assert.ok(a > 0 && a < 3, `pitch ${p}: ${a}`);
    assert.ok(losses.every((l) => l <= a + 0.05), `pitch ${p}: sudden loss ${Math.max(...losses)}`);
    assert.ok(losses.slice(0, -1).every((l) => l > a - 0.05), `pitch ${p}: uneven`);
  }
});

test('a pass reaches its man at a playable speed on every pitch, also a long one', () => {
  for (let pitch = 0; pitch < 7; pitch++) for (const metres of [5, 12, 22, 38]) {
    const s = newMatch(1, setup({ pitch }));
    s.phase = 'play';
    for (const [t, team] of s.teams.entries()) team.forEach((p, i) => Object.assign(p, { off: t || (i !== 8 && i !== 9) ? 1 : 0 }));
    const [from, to] = [s.teams[0][8], s.teams[0][9]];
    Object.assign(from, { x: 4 * M, y: H / 2, fx: 1000, fy: 0, pa: 9 });
    Object.assign(to, { x: from.x + metres * M, y: H / 2 });
    Object.assign(s.ball, { x: from.x + 360, y: from.y });
    Object.assign(s, { ownerTeam: 0, ownerIdx: 8, lastTouch: 0, lastIdx: 8, controlled: [8, 1], hold: [1, 0], prevInput: [KICK, 0] });
    const mark = { x: to.x, y: to.y };
    step(s, [0, 0]);
    assert.equal(s.passTo, 9);
    let f = 0;
    while (s.ball.x < mark.x - M / 2 && f++ < 600 && s.ownerTeam < 0) { Object.assign(to, { x: mark.x, y: mark.y + 3 * M, ax: 0, ay: 0 }); step(s, [0, 0]); }
    const ms = Math.hypot(...vel(s.ball)) * 60 / M;
    assert.ok(ms >= 4 && ms <= 8, `pitch ${pitch}, ${metres} m: arrives at ${ms.toFixed(1)} m/s`);
  }
});

const POST = W / 2 + GOAL_HALF + POST_R; // centre of the right-hand post
/** A ball shot from `from` at the goal line y = 0 towards (x, y = 0, z): how it ends up, in a second. */
function aimAtGoal(x: number, o: { from?: [number, number]; speed?: number; z?: number } = {}) {
  const [fx, fy] = o.from ?? [x, 6 * M], speed = o.speed ?? 320, d = Math.hypot(x - fx, fy), ticks = d / speed;
  const vz = o.z === undefined ? 0 : Math.round((o.z + 3 * ticks * ticks / 2) / ticks);
  const s = loose({ x: fx, y: fy, vx: Math.round((x - fx) / d * speed), vy: Math.round(-fy / d * speed), vz });
  let hit = false;
  for (let i = 0; i < 90 && s.phase === 'play'; i++) { step(s, [0, 0]); hit ||= s.frameHit === s.frame; }
  return { s, hit };
}

test('a shot at a post or the bar comes back, one inside the post goes in, one just outside stays out of the net', () => {
  for (const [name, x, z] of [['post', POST, undefined], ['bar', W / 2, CROSSBAR]] as const) {
    const { s, hit } = aimAtGoal(x, { z });
    assert.ok(hit, name);
    assert.deepEqual([s.phase, s.score], ['play', [0, 0]], name);
    assert.ok(s.ball.y > 0 && s.ball.vy >= 0, `${name}: y ${s.ball.y}, vy ${s.ball.vy}`);
  }
  // Speed kept off the frame: 60-70%.
  const s = loose({ x: POST, y: 500, vy: -300 });
  for (let i = 0; i < 3 && s.frameHit === undefined; i++) step(s, [0, 0]);
  assert.ok(s.ball.vy > 0.6 * 300 && s.ball.vy < 0.7 * 300, `${s.ball.vy}`);
  // Inside of the post: in off it.
  const inOff = aimAtGoal(W / 2 + GOAL_HALF - BALL_R + 100);
  assert.ok(inOff.hit);
  assert.deepEqual(inOff.s.score, [1, 0]);
  assert.deepEqual(aimAtGoal(W / 2 + GOAL_HALF - BALL_R - 20).s.score, [1, 0]);
  for (const x of [POST + POST_R + BALL_R + 20, POST + 330]) {
    const wide = aimAtGoal(x);
    assert.deepEqual([wide.s.phase, wide.s.score], ['out', [0, 0]], `${x}`);
    for (let i = 0; i < 29; i++) { step(wide.s, [0, 0]); assert.ok(wide.s.ball.y > 0 || Math.abs(wide.s.ball.x - W / 2) >= GOAL_HALF, `drawn into the net: ${wide.s.ball.x}`); }
  }
});

test('the fastest shot does not pass through the frame from any angle', () => {
  for (const from of [[W / 2, 6 * M], [W / 2 - 10 * M, 3 * M], [W / 2 + 14 * M, 5 * M], [W / 2 + 6 * M, 16 * M]] as [number, number][]) {
    for (let off = -300; off <= 300; off += 50) for (const speed of [480, 600]) {
      // Aimed so that the path meets the post: it must strike it.
      assert.ok(aimAtGoal(POST + off, { from, speed }).hit, `post from ${from} off ${off} at ${speed}`);
    }
    for (let off = -250; off <= 250; off += 50) assert.ok(aimAtGoal(W / 2, { from, speed: 600, z: CROSSBAR + POST_R + off }).hit, `bar from ${from} off ${off}`);
  }
});

test('a penalty off the post: the taker may not score the rebound; in the shoot-out it is a miss, and a wide one stays out', () => {
  const kickAt = (x: number, shootout: boolean) => {
    const s = newMatch(1, setup({ penalties: true }));
    if (shootout) { Object.assign(s, { period: 3, phase: 'half', timer: 1 }); step(s, [0, 0]); while (s.phase !== 'play') step(s, [0, 0]); }
    else { s.phase = 'play'; s.pk = { team: 0, idx: 10, kicked: 0, t: 0, dive: 0, wait: 0 }; }
    const t = s.pk!.team, gk = s.teams[1 - t][0];
    Object.assign(gk, { off: 1 });
    Object.assign(s.pk!, { kicked: 1 });
    const d = Math.hypot(x - W / 2, PEN_SPOT);
    s.set = null; s.ownerTeam = s.ownerIdx = -1; s.lastTouch = t; s.lastIdx = s.pk!.idx;
    Object.assign(s.ball, { x: W / 2, y: PEN_SPOT, z: 0, vx: Math.round((x - W / 2) / d * 380), vy: Math.round(-PEN_SPOT / d * 380), vz: 0 });
    return { s, t };
  };
  const post = kickAt(POST, true);
  while (post.s.phase === 'play') step(post.s, [0, 0]);
  assert.ok(post.s.frameHit, 'off the post');
  assert.deepEqual([post.s.event, post.s.so!.goals], ['miss', [0, 0]]);
  const wide = kickAt(POST + 500, true);
  while (wide.s.phase === 'play') step(wide.s, [0, 0]);
  assert.equal(wide.s.event, 'miss');
  while (wide.s.phase === 'goal') { assert.ok(wide.s.ball.y > 0 || Math.abs(wide.s.ball.x - W / 2) >= GOAL_HALF, 'drawn into the net'); step(wide.s, [0, 0]); }
  const open = shoot(whistle(penaltyFor(1, 0)), UP), taker = open.teams[0][open.pk!.idx];
  for (const p of open.teams.flat()) p.off = p === taker ? 0 : 1;
  const d = Math.hypot(POST - W / 2, PEN_SPOT);
  Object.assign(open.ball, { x: W / 2, y: PEN_SPOT, z: 0, vx: Math.round((POST - W / 2) / d * 300), vy: Math.round(-PEN_SPOT / d * 300), vz: 0 });
  for (let i = 0; i < 120 && !open.frameHit; i++) step(open, [0, 0]);
  assert.ok(open.frameHit, 'off the post');
  Object.assign(taker, { x: open.ball.x + open.ball.vx * 15, y: open.ball.y + open.ball.vy * 15 }); // into the path of the rebound
  let near = Infinity;
  for (let i = 0; i < 60 && open.phase === 'play'; i++) {
    step(open, [vecBits(open.ball.x - taker.x, open.ball.y - taker.y, 0), 0]);
    near = Math.min(near, Math.hypot(open.ball.x - taker.x, open.ball.y - taker.y));
    assert.deepEqual([open.ownerTeam, open.lastIdx], [-1, open.teams[0].indexOf(taker)]);
  }
  assert.ok(near < M / 2, `the taker got to the rebound: ${near}`);
  assert.deepEqual(open.score, [0, 0]);
});

test('a bounce costs a flying ball some of its pace: 10-25% at a hard touch-down, less on a frozen pitch', () => {
  const lost = [0, 1, 2, 3, 4, 5, 6].map((pitch) => {
    const s = loose({ z: 100, vx: 300, vz: -80 }, pitch);
    step(s, [0, 0]); // the last tick in the air
    const before = vel(s.ball)[0];
    step(s, [0, 0]); // touch-down
    assert.ok(s.ball.vz > 0, 'bounced');
    return 100 * (1 - vel(s.ball)[0] / before);
  });
  for (const [pitch, l] of lost.entries()) assert.ok(pitch ? l >= 9.5 && l <= 25.5 : l > 3 && l < 10, `pitch ${pitch}: ${l.toFixed(1)}%`);
});

/** Ticks until the controlled man, stick held, is within 10% of `want` (his velocity x), from where he is. */
function ticksTo(s: State, stick: number, want: number): number {
  const p = s.teams[0][s.controlled[0]];
  for (let f = 1; f <= 300; f++) { step(s, [stick, 0]); if (Math.abs(p.ax - want) <= Math.abs(want) / 10) return f; }
  return Infinity;
}
function runner(pitch = 4) {
  const s = newMatch(1, setup({ pitch }));
  s.phase = 'play';
  for (const p of s.teams.flat()) p.off = 1;
  const p = s.teams[0][10];
  Object.assign(p, { off: 0, x: W / 4, y: H / 2 });
  Object.assign(s.ball, { x: W - M, y: H / 2 });
  return { s, p };
}

test('a man takes 0.3-0.45 s to full speed, moves on the very next tick, brakes quicker and needs longer to reverse', () => {
  const { s, p } = runner();
  step(s, [RIGHT, 0]);
  assert.ok(p.ax > 0 && p.x > W / 4, 'first tick');
  for (let i = 0; i < 60; i++) step(s, [RIGHT, 0]);
  const top = p.ax;
  const stop = () => { let f = 0; while (p.ax && f < 300) { step(s, [0, 0]); f++; } return f; };
  const brake = stop(), start = 1 + ticksTo(s, RIGHT, top) - 1, reverse = ticksTo(s, LEFT, -top);
  assert.ok(start >= 18 && start <= 27, `start ${start}`);
  assert.ok(brake < start && brake > 5, `brake ${brake}`);
  assert.ok(reverse > start * 1.4, `reverse ${reverse}`);
  // A sharp turn costs speed.
  for (let i = 0; i < 40; i++) step(s, [LEFT, 0]);
  let slowest = top;
  for (let i = 0; i < 30; i++) { step(s, [UP, 0]); slowest = Math.min(slowest, Math.hypot(p.ax, p.ay)); }
  assert.ok(slowest < 0.85 * top, `turn ${slowest} of ${top}`);
});

test('on ice a man slides long and starts slowly', () => {
  const times = [0, 4].map((pitch) => {
    const { s, p } = runner(pitch);
    for (let i = 0; i < 120; i++) step(s, [RIGHT, 0]);
    const x = p.x;
    for (let i = 0; i < 120; i++) step(s, [0, 0]);
    return p.x - x;
  });
  assert.ok(times[0] > 1.6 * times[1], `${times}`);
});

test('a computer man arrives at his spot and stays, on every pitch', () => {
  for (let pitch = 0; pitch < 7; pitch++) {
    const { s, p } = runner(pitch);
    Object.assign(s, { phase: 'out', timer: 600, restart: { type: 'throw', team: 0, idx: 10, x: 0, y: H / 2 - 10 * M } });
    s.restart!.x = M;
    let arrived = -1;
    for (let f = 0; f < 500; f++) {
      step(s, [0, 0]);
      const near = Math.hypot(p.x - M, p.y - s.restart!.y) < 200;
      if (near && arrived < 0) arrived = f;
      else if (arrived >= 0) assert.ok(near, `pitch ${pitch}: left the spot at ${f}`);
    }
    assert.ok(arrived >= 0, `pitch ${pitch}: never arrived`);
  }
});

/** The closest any two men on their feet are. */
function closest(men: { x: number; y: number }[]) {
  let d = Infinity;
  for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) d = Math.min(d, Math.hypot(men[i].x - men[j].x, men[i].y - men[j].y));
  return d;
}

test('men do not run through each other: a runner goes round, the man with the ball is not bulldozed', () => {
  const { s, p } = runner();
  const q = s.teams[1][5];
  Object.assign(q, { off: 0, x: p.x + 4 * M, y: p.y, down: 0 });
  Object.assign(s, { ownerTeam: -1 });
  let near = Infinity;
  for (let i = 0; i < 80; i++) {
    q.cool = 0;
    step(s, [RIGHT, 0]);
    near = Math.min(near, Math.hypot(p.x - q.x, p.y - q.y));
  }
  assert.ok(near > 0.4 * M, `ran through: ${near}`);
  assert.ok(p.x > W / 4 + 6 * M, `stuck behind him at ${p.x}`);

  // Run into from behind while he has the ball, he stays where he is.
  const held = runner(), man = held.p, rival = held.s.teams[1][5];
  Object.assign(man, { fx: 1000, fy: 0 });
  Object.assign(rival, { off: 0, x: man.x - 3 * M, y: man.y, down: 0 });
  Object.assign(held.s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 5] });
  const at = [man.x, man.y];
  let closest = Infinity;
  for (let i = 0; i < 80; i++) {
    step(held.s, [0, RIGHT]);
    closest = Math.min(closest, Math.hypot(man.x - rival.x, man.y - rival.y));
  }
  assert.ok(closest < 0.6 * M, `never touched: ${closest}`);
  assert.deepEqual([man.x, man.y, held.s.ownerIdx], [...at, 10]);
});

test('11 men sent to one spot do not pile up, and all walk away when sent elsewhere', () => {
  for (const team of [0, 1]) {
    const s = newMatch(1, setup());
    for (const p of s.teams.flat()) p.off = 1;
    const men = s.teams[team];
    men.forEach((p, i) => Object.assign(p, { off: 0, x: W / 2 + (i - 5) * M, y: H / 2 + ((i % 3) - 1) * 4 * M }));
    const send = (x: number, y: number, ticks: number) => {
      Object.assign(s, { phase: 'out', restart: { type: 'throw', team, idx: 0, x, y } });
      for (let f = 0; f < ticks; f++) {
        s.timer = 600;
        for (let i = 0; i < 11; i++) Object.assign(s.restart!, { idx: i }), step(s, [0, 0]);
      }
    };
    s.tactics[team] = [s.tactics[team][0].map(() => [500, 500])];
    s.tactic[team] = 0;
    send(W / 2, H / 2, 40);
    assert.ok(closest(men) > 0.3 * M, `piled up: ${closest(men)}`);
    const before = men.map((p) => [p.x, p.y]);
    s.tactics[team] = [s.tactics[team][0].map((_, i) => [i * 100, 100])];
    send(W / 2, H / 2, 20);
    men.forEach((p, i) => i && assert.ok(Math.hypot(p.x - before[i][0], p.y - before[i][1]) > M, `man ${i} is stuck`));
  }
});

test('in a match men rarely overlap and nobody pushes on the spot for 2 s', () => {
  let overlaps = 0, men = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const s = newMatch(seed, setup());
    const still = new Map<object, { x: number; y: number; n: number }>();
    while (s.phase !== 'end') {
      step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
      if (s.phase !== 'play' || stoppage(s)) { still.clear(); continue; }
      const on = s.teams.flat().filter((p) => !p.off && !p.down && !p.slide);
      men += on.length;
      overlaps += on.filter((p) => on.some((q) => q !== p && Math.hypot(p.x - q.x, p.y - q.y) < 0.4 * M)).length;
      for (const p of on) {
        const q = still.get(p);
        if (!q || (!p.vx && !p.vy) || Math.hypot(p.x - q.x, p.y - q.y) > M / 2) still.set(p, { x: p.x, y: p.y, n: 0 });
        else assert.ok(++q.n < 120, `seed ${seed} frame ${s.frame}: stuck at ${p.x},${p.y}`);
      }
    }
  }
  assert.ok(overlaps < men * 0.005, `${(100 * overlaps) / men}%`);
});

/** A ball struck at 18 m/s straight at a standing man with control `co`: where it is a second later, and the tick of the touch. */
function firstTouch(co: number, speed = 307, seed = 1) {
  const { s, p } = runner();
  s.rng = seed;
  Object.assign(p, { co, fx: -1000, fy: 0 });
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 1, noHands: true });
  Object.assign(s.ball, { x: p.x - M, y: p.y, z: 0, vx: speed, vy: 0, vz: 0 });
  let before = speed, after = 0, owner = -1;
  for (let f = 0; f < 60 && s.lastTouch !== 0; f++) {
    before = Math.hypot(...vel(s.ball));
    step(s, [0, 0]);
    after = Math.hypot(...vel(s.ball)); owner = s.ownerTeam;
  }
  const cool = p.cool;
  for (let i = 0; i < 60 && s.phase === 'play' && s.ownerTeam < 0; i++) { p.cool = 30; step(s, [0, 0]); }
  return { s, p, before, after, owner, cool, away: Math.hypot(s.ball.x - p.x, s.ball.y - p.y) / M };
}

test('a fast ball is not stopped dead: it comes off the man, further the weaker his control', () => {
  const good = firstTouch(9), weak = firstTouch(2);
  for (const t of [good, weak]) {
    assert.ok(t.before > 256, `${t.before}`);
    assert.equal(t.owner, -1, 'not taken');
    assert.ok(t.cool > 0 && t.after < t.before, `${t.after}`);
    assert.deepEqual([t.s.lastTouch, t.s.lastIdx], [0, 10]);
  }
  assert.ok(good.away < 1.2, `good: ${good.away} m`);
  assert.ok(weak.away > 2.5, `weak: ${weak.away} m`);
  const slow = firstTouch(2, 120);
  assert.deepEqual([slow.owner, slow.s.ownerIdx], [0, 10], 'a slow pass is taken at once');
});

test('PASS pressed just after a heavy first touch kicks that ball, it does not slide', () => {
  const { s, p } = runner();
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: 10, touched: s.frame, controlled: [10, 1] });
  Object.assign(s.ball, { x: p.x + 700, y: p.y, z: 0, vx: 0, vy: 0, vz: 0 });
  p.cool = 30;
  step(s, [KICK, 0]);
  assert.equal(p.slide, 0);
  step(s, [0, 0]);
  assert.ok(s.ball.vx || s.ball.vy, 'kicked');
  assert.ok(s.noHands);
});

/** The furthest and the nearest the owned ball gets from a man with control `co` running for a while, then his distance once stopped. */
function dribbling(co: number, ticks = 60, from = 36) {
  const { s, p } = runner();
  Object.assign(p, { co });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 1] });
  let max = 0, min = Infinity;
  for (let i = 0; i < ticks; i++) {
    step(s, [RIGHT, 0]);
    const d = (s.ball.x - p.x) / M;
    if (i >= from) { max = Math.max(max, d); min = Math.min(min, d); }
  }
  for (let i = 0; i < 40; i++) step(s, [0, 0]);
  return { max, min, stopped: (s.ball.x - p.x) / M, s };
}

test('a dribbled ball runs ahead in touches, further at speed and with weaker control, and comes back to the foot', () => {
  const good = dribbling(9), weak = dribbling(3);
  assert.ok(weak.max > good.max + 0.3 && good.max > 0.55, `${weak.max} ${good.max}`);
  assert.ok(weak.max - weak.min > 0.5 && weak.max < 2.2, `${weak.min}..${weak.max}`);
  const early = dribbling(3, 20, 0); // the first touch, still getting up speed
  assert.ok(early.max < weak.max - 0.3, `less at less speed: ${early.max} ${weak.max}`);
  for (const d of [good, weak]) assert.ok(Math.abs(d.stopped - 360 / M) < 0.01, `${d.stopped}`);
  assert.equal(weak.s.ownerIdx, 10);
});

test('PASS kicks at once even with the ball a metre ahead', () => {
  const { s, p } = runner();
  Object.assign(p, { co: 2 });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 1] });
  for (let i = 0; i < 32; i++) step(s, [RIGHT, 0]);
  assert.ok(s.ball.x - p.x > M, `${(s.ball.x - p.x) / M}`);
  step(s, [RIGHT | KICK, 0]);
  step(s, [RIGHT, 0]);
  assert.equal(s.ownerTeam, -1);
  assert.ok(s.ball.vx > 150);
});

test('a ball dribbled into a post comes off it instead of passing through', () => {
  const { s, p } = runner();
  Object.assign(p, { x: POST, y: 4 * M, fx: 0, fy: -1000 });
  Object.assign(s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 1] });
  Object.assign(s.ball, { x: POST, y: 4 * M - 360 });
  for (let i = 0; i < 90 && s.ownerTeam === 0; i++) step(s, [UP, 0]);
  assert.equal(s.ownerTeam, -1);
  assert.ok(s.frameHit && s.ball.y > 0, `${s.ball.y}`);
});

test('a keeper\'s throw that bounces off a team-mate does not put it back in his hands', () => {
  const { s, p } = runner();
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: 0, noHands: true });
  Object.assign(s.ball, { x: p.x - 700, y: p.y, z: 0, vx: 340, vy: 0, vz: 0 });
  for (let i = 0; i < 5 && s.lastIdx === 0; i++) step(s, [0, 0]);
  assert.deepEqual([s.lastIdx, s.ownerTeam, s.noHands], [10, -1, true]);
});

test('a substitution at a stoppage does not wipe a word off the screen', () => {
  for (const event of ['goal', 'offside', 'free', 'throw'] as const) {
    const s = newMatch(1, setup());
    Object.assign(s, { phase: 'out', timer: 60, restart: { type: 'free', team: 0, idx: 5, x: W / 2, y: H / 2 }, frame: 100, event, eventFrame: 100 });
    const on = s.bench[0][1];
    step(s, [cmd(CMD_SUB, 5, on), 0]);
    assert.deepEqual([s.teams[0][5].n, s.event], [on, event === 'throw' ? 'sub' : event]); // a throw-in shows no word
    s.frame += 90; // the label is gone
    step(s, [cmd(CMD_SUB, 6, s.bench[0][1]), 0]);
    assert.equal(s.event, 'sub');
  }
});

test('the button for a heavy first touch is spent with the kick', () => {
  const { s, p } = runner();
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: 10, controlled: [10, 1], touched: s.frame });
  const tap = () => {
    Object.assign(s.ball, { x: p.x + M / 2, y: p.y, z: 0, vx: 0, vy: 0, vz: 0 });
    step(s, [KICK, 0]); step(s, [0, 0]);
    return Math.hypot(s.ball.vx, s.ball.vy);
  };
  Object.assign(p, { fx: 1000, fy: 0 });
  assert.ok(tap() > 100, 'kicked');
  p.cool = 14;
  tap();
  assert.ok(p.slide > 0, 'kicked again instead of sliding');
});

test('nothing left of an earlier flight bends the next kick', () => {
  const kickOff = (rest: number) => {
    const s = newMatch(1, setup());
    Object.assign(s.ball, { xf: rest, yf: -rest, vxf: rest, vyf: -rest });
    while (s.phase !== 'play') step(s, [0, 0]);
    step(s, [KICK, KICK]); step(s, [0, 0]);
    for (let i = 0; i < 30; i++) step(s, [0, 0]);
    return s.ball;
  };
  assert.deepEqual(kickOff(255), kickOff(0));
});

test('the ball comes off a post no lower than the grass', () => {
  const { s, p } = runner();
  p.off = 1;
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1 });
  Object.assign(s.ball, { x: POST, y: 450, z: 0, vx: 0, vy: -200, vz: -60 });
  step(s, [0, 0]);
  assert.ok(s.frameHit && s.ball.z >= 0, `${s.ball.z}`);
});

test('the whistle for offside keeps the line as it was judged, also through the free kick', () => {
  const s = offsideScene();
  ballTo(s, 0, 10);
  assert.deepEqual([s.event, s.offsideCall], ['offside', { team: 0, y: 30 * M }]);
  for (let i = 0; i < 90; i++) step(s, [0, 0]);
  assert.deepEqual(s.offsideCall, { team: 0, y: 30 * M });
});

// Group 6: shape, marking, pressing and support.

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / M;
/** Outfield men of team t in formation line `line`. */
const inLine = (s: State, t: number, line: number) => s.teams[t].filter((p, i) => i && !p.off && lineOf(s.tactics[t][s.tactic[t]][i], i) === line);

/**
 * Team 1's man 6 stands with the ball `from` metres out from team 0's goal (at y = H) while everybody else
 * moves for a few seconds; `at` pins more of team 1: [slot, x, metres out].
 */
function siege(from: number, x = W / 2, at: number[][] = []): State {
  const s = newMatch(1, setup());
  s.phase = 'play';
  const pinned = [[6, x, from], ...at];
  for (let f = 0; f < 420; f++) {
    for (const [i, px, out] of pinned) Object.assign(s.teams[1][i], { x: px, y: H - out * M, vx: 0, vy: 0, ax: 0, ay: 0, down: 0 });
    Object.assign(s, { ownerTeam: 1, ownerIdx: 6, lastTouch: 1, lastIdx: 6, set: null, phase: 'play' });
    step(s, [cpuInput(s, 0), 0]); // team 0 presses as the computer would
  }
  return s;
}

test('the defensive line steps up when the ball is far, drops as it comes, and stays in front of the keeper', () => {
  const [far, middle, close] = [70, 35, 12].map((from) => {
    const s = siege(from), depths = inLine(s, 0, 1).map((p) => (H - p.y) / M), keeper = (H - s.teams[0][0].y) / M;
    assert.ok(Math.min(...depths) > keeper, `ball at ${from} m: a defender ${Math.min(...depths)} behind the keeper ${keeper}`);
    assert.ok(Math.min(...depths) > 5.5, `ball at ${from} m: a defender in the goal area`);
    return depths.reduce((a, b) => a + b, 0) / depths.length;
  });
  assert.ok(far > 25 && middle < far - 10 && middle > 12 && close < middle - 5, `${far} ${middle} ${close}`);
});

test('attackers near the goal are picked up, each by another man on the goal side', () => {
  const at = [[8, W / 2 - 6 * M, 11], [9, W / 2 + 6 * M, 9], [10, W / 2 + M, 18]];
  const s = siege(22, 8 * M, at);
  for (const [i] of at) {
    const q = s.teams[1][i], p = s.teams[0][s.marks![0].indexOf(i)]; // one man for one attacker
    assert.ok(p && gap(p, q) < 4 && p.y > q.y, `attacker ${i}: ${p && gap(p, q).toFixed(1)} m, ${p && (p.y - q.y) / M}`);
  }
});

test('one man presses the ball, a second covers between it and the goal', () => {
  const s = siege(45);
  const [first, second] = s.teams[0].slice(1).sort((a, b) => gap(a, s.ball) - gap(b, s.ball));
  assert.ok(gap(first, s.ball) < 2, `${gap(first, s.ball)}`);
  assert.ok(second.y > s.ball.y + 2 * M && gap(second, s.ball) < 9, `${(second.y - s.ball.y) / M} m goal-side, ${gap(second, s.ball)} away`);
});

/** Shape and support measured over a few shared CPU matches. */
const shape = (() => {
  const n = { third: 0, behind: 0, area: 0, attackers: 0, loose: 0, poss: 0, free: 0, ticks: 0, turns: 0 };
  return () => {
    if (n.ticks) return n;
    for (let seed = 1; seed <= 5; seed++) {
      const s = newMatch(seed, setup({ teams: [teamSetup(TEAMS[seed]), teamSetup(TEAMS[seed + 60])], minutes: 4 }));
      const was = new Map<object, number[]>();
      while (s.phase !== 'end') {
        step(s, [cpuInput(s, 0), cpuInput(s, 1)]);
        if (s.phase !== 'play' || stoppage(s)) continue;
        for (const t of [0, 1]) {
          const gy = goalLine(s, t), out = (p: { y: number }) => Math.abs(p.y - gy) / M, men = s.teams[t].slice(1).filter((p) => !p.off);
          for (const [i, p] of s.teams[t].entries()) {
            const v = was.get(p);
            if (i && i !== s.controlled[t] && !p.off) { n.ticks++; if (v && p.vx * v[0] + p.vy * v[1] < 0) n.turns++; }
            was.set(p, [p.vx, p.vy]);
          }
          if (s.ownerTeam !== 1 - t || out(s.ball) >= 35) continue;
          const backs = inLine(s, t, 1).filter((p) => Math.abs(s.tactics[t][s.tactic[t]][s.teams[t].indexOf(p)][0] - 500) < 220);
          n.third++;
          if (backs.some((p) => out(p) < out(s.teams[t][0]))) n.behind++;
          if (backs.some((p) => out(p) < 5.5)) n.area++;
          for (const q of s.teams[1 - t].slice(1)) if (!q.off && out(q) < 25) { n.attackers++; if (!men.some((p) => gap(p, q) < 4)) n.loose++; }
        }
        if (s.ownerTeam < 0 || !s.ownerIdx) continue;
        const o = s.teams[s.ownerTeam][s.ownerIdx], opp = s.teams[1 - s.ownerTeam].filter((p) => !p.off);
        n.poss++;
        // Free: within 25 m, nobody within 4 m of him, nobody within 1.5 m of the way there.
        if (s.teams[s.ownerTeam].some((q, i) => i && q !== o && !q.off && gap(o, q) < 25 && !opp.some((p) => {
          const k = Math.min(1, ((p.x - o.x) * (q.x - o.x) + (p.y - o.y) * (q.y - o.y)) / ((q.x - o.x) ** 2 + (q.y - o.y) ** 2 || 1));
          return gap(p, q) < 4 || (k > 0 && gap(p, { x: o.x + (q.x - o.x) * k, y: o.y + (q.y - o.y) * k }) < 1.5);
        }))) n.free++;
      }
    }
    return n;
  };
})();

test('in matches the centre-backs stay out of their goal area and in front of the keeper, and attackers are marked', () => {
  const n = shape();
  assert.ok(n.behind < n.third * 0.02, `behind the keeper ${(100 * n.behind) / n.third}%`);
  assert.ok(n.area < n.third * 0.2, `in the goal area ${(100 * n.area) / n.third}%`);
  assert.ok(n.loose < n.attackers * 0.3, `unmarked ${(100 * n.loose) / n.attackers}%`);
});

test('the man with the ball mostly has a free team-mate to pass to, and men do not twitch on the spot', () => {
  const n = shape();
  assert.ok(n.free > n.poss * 0.77, `${(100 * n.free) / n.poss}%`);
  assert.ok(n.turns < n.ticks / 100, `${(60 * n.turns) / n.ticks} turns a second`);
});

test('the much stronger team wins far more often than it loses', () => {
  const skill = (t: (typeof TEAMS)[number]) => t.players.reduce((a, p) => a + p.pa + p.sh + p.ta + p.co + p.sp, 0) / t.players.length;
  const ranked = [...TEAMS].sort((a, b) => skill(b) - skill(a));
  let won = 0, lost = 0;
  for (let m = 0; m < 12; m++) {
    const teams = [teamSetup(ranked[m]), teamSetup(ranked[ranked.length - 1 - m])];
    const s = play(m + 1, { teams: m % 2 ? teams.reverse() : teams });
    const [a, b] = m % 2 ? [s.score[1], s.score[0]] : s.score;
    if (a > b) won++; else if (b > a) lost++;
  }
  assert.ok(won >= 7 && lost <= 2, `won ${won}, lost ${lost} of 12`);
});

/** Everybody gone but the listed men, [team, slot, x, y]; team 0 attacks y = 0 unless `sides` says otherwise. */
function cast(men: number[][], sides = [-1, 1]): State {
  const s = newMatch(1, setup());
  Object.assign(s, { phase: 'play', sides });
  for (const p of s.teams.flat()) p.off = 1;
  for (const [t, i, x, y] of men) Object.assign(s.teams[t][i], { off: 0, x, y, down: 0 });
  return s;
}

test('support runs are the same whichever way a side attacks', () => {
  const depth = (a: number) => {
    const at = (out: number) => (a === -1 ? H - out * M : out * M);
    const x = a === -1 ? 4 * M : W - 4 * M; // the holder far off to one side, the pitch turned round with the attack
    const s = cast([[0, 10, x, at(101)], [0, 7, W / 2, at(60)]], [a, -a]);
    Object.assign(s, { ownerTeam: 0, ownerIdx: 10, lastTouch: 0, lastIdx: 10, controlled: [10, 1] });
    Object.assign(s.ball, { x, y: at(101) });
    for (let i = 0; i < 300; i++) step(s, [0, 0]);
    return Math.abs(s.teams[0][7].y - at(0)) / M;
  };
  assert.ok(Math.abs(depth(-1) - depth(1)) < 1, `${depth(-1)} m and ${depth(1)} m from the own goal`);
});

test('a parry never sends the ball off faster than it came, and a shot near a post is tipped out for a corner', () => {
  let parries = 0, corners = 0;
  for (let seed = 1; seed <= 4; seed++) for (const out of [1, 4, 7.5, 11, 15]) for (const aside of [0, 2.5, 3.3]) for (const speed of [280, 340, 440]) {
    const x = W / 2 + aside * M, y = out * M, s = cast([[1, 0, x, y]]);
    s.rng = seed * 7919;
    Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: 10 });
    Object.assign(s.ball, { x, y: y + 500, z: 0, vx: 0, vy: -speed, vz: 0 });
    step(s, [0, 0]);
    if (s.event !== 'parry') continue;
    parries++;
    assert.ok(Math.abs(s.ball.vy) <= speed && Math.abs(s.ball.vx) <= 280 + speed / 4, `${out} m out, ${aside} m aside: ${s.ball.vx},${s.ball.vy} from ${speed}`);
    if (out !== 1 || !aside) continue;
    for (let i = 0; i < 120 && s.phase === 'play'; i++) step(s, [0, 0]);
    assert.equal(s.restart?.type, 'corner', `${aside} m aside at ${speed}`);
    corners++;
  }
  assert.ok(parries > 40 && corners > 5, `${parries} parries, ${corners} corners`);
});

/** The CPU presses on some frame: for how many ticks it keeps that very word, counted over many presses. */
function charged(s: State, level: number): Record<number, number> {
  const n: Record<number, number> = {};
  for (let f = 100; f < 2100; f++) {
    Object.assign(s, { frame: f, prevInput: [0, 0], hold: [0, 0] });
    const press = cpuInput(s, 0, true, level);
    if (!(press & KICK)) continue;
    let ticks = 0;
    do {
      ticks++;
      Object.assign(s, { frame: f + ticks, prevInput: [press & 31, 0], hold: [ticks, 0] });
    } while (ticks < 60 && cpuInput(s, 0, true, level) === press);
    n[ticks] = (n[ticks] ?? 0) + 1;
  }
  return n;
}

test('only the easy computer leaves its own shot alone: running after the ball would bend it too', () => {
  // A shot heading wide of the post, with the steered man beside its path.
  const s = cast([[0, 10, W / 2 - 8 * M, 20 * M]]);
  Object.assign(s, { frame: 100, ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: 9, controlled: [10, 1], after: { team: 0, ticks: 20 } });
  Object.assign(s.ball, { x: W / 2 + 6 * M, y: 20 * M, vx: 0, vy: -400 });
  for (let f = 100; f < 103; f++) {
    s.frame = f;
    assert.deepEqual([0, 1, 2].map((level) => cpuInput(s, 0, true, level)), [0, LEFT, LEFT]);
  }
});

test('the computer finishes the kick it started: a long shot stays a shot, a short pass stays a pass', () => {
  const holder = (x: number, out: number, more: number[][] = []) => {
    const s = cast([[0, 10, x, out * M], ...more]);
    Object.assign(s, { ownerTeam: 0, ownerIdx: 10, controlled: [10, 1] });
    Object.assign(s.ball, { x, y: out * M });
    return s;
  };
  // Easy, normal, hard. A shot is held longer than the longest pass (9 ticks), an easy one not as long.
  for (const [level, shot] of [10, 13, 13].entries()) {
    const long = charged(holder(W / 2, 25), level);
    assert.deepEqual(Object.keys(long), [`${shot}`], `level ${level}, long shot: ${JSON.stringify(long)}`);
    assert.ok(long[shot] > 5, `level ${level}: ${long[shot]} long shots`);
    // On the wing near the goal line with a man on him: mostly a short pass, now and then a charged cross.
    // The mate is well ahead (hard passes to no other), with two of theirs behind him to keep him onside.
    const wing = charged(holder(8 * M, 12, [[0, 9, W / 2, 5 * M], [1, 5, 10 * M, 10 * M], [1, 0, W / 2 + 10 * M, M], [1, 2, W - 5 * M, 2 * M]]), level);
    assert.deepEqual(Object.keys(wing), ['1', '20'], `level ${level}, wing: ${JSON.stringify(wing)}`);
    assert.ok(wing[1] > 3 * wing[20], `level ${level}: ${JSON.stringify(wing)}`);
  }
});

test('the computer does not slide at the last man\'s chance: a team-mate down or far across does not cover', () => {
  const slides = (x: number, down: number) => {
    const s = cast([[0, 5, W / 2, H - 24 * M], [0, 2, x, H - 10 * M], [1, 10, W / 2, H - 25 * M]]);
    s.teams[0][2].down = down;
    Object.assign(s, { ownerTeam: 1, ownerIdx: 10, controlled: [5, 10] });
    Object.assign(s.ball, { x: W / 2, y: H - 25 * M });
    let n = 0;
    for (let f = 0; f < 2000; f++) { s.frame = f; if (cpuInput(s, 0) & KICK) n++; }
    return n;
  };
  assert.ok(slides(W / 2, 0) > 0);
  assert.deepEqual([slides(W / 2, 30), slides(W / 2 + 20 * M, 0)], [0, 0]);
});
