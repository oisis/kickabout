import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { stoppage, step, H, M, W, type State } from "../src/sim.ts";
import { cpuInput } from "../src/ai.ts";
import { TEAMS, teamSetup } from "../src/data.ts";
import type { MatchRun } from "../src/match.ts";

// --- a fake of what src/audio.ts uses: two events, visibility, Web Audio and fetch ---

type Buf = { name: string; getChannelData: () => Float32Array };
const param = () => ({
  value: 0,
  target: null as number | null,
  setTargetAtTime(v: number) {
    this.target = v;
  },
  setValueAtTime() {},
  exponentialRampToValueAtTime() {},
});
class Node {
  out: Node | null = null;
  gain = param();
  frequency = param();
  Q = param();
  playbackRate = param();
  type = "";
  loop = false;
  buffer: Buf | null = null;
  started = false;
  stopped = false;
  connect<T>(to: T): T {
    this.out = to as Node;
    return to;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}

let copies = 0;
/** A fresh copy of the audio module with its own fake browser; `t` also gets mocked timers. */
async function boot(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] }); // the synthesised tune runs on a timer
  const on: Record<string, () => void> = {};
  const contexts: FakeContext[] = [],
    sources: Node[] = [];
  const files: Record<string, () => void> = {};
  const fetched: string[] = [];
  const document = {
    hidden: false,
    addEventListener: (type: string, f: () => void) => {
      on[type] = f;
    },
  };
  const source = () => {
    const n = new Node();
    sources.push(n);
    return n;
  };

  class FakeContext {
    state = "running";
    resumes = 0;
    currentTime = 0;
    sampleRate = 8;
    destination = new Node();
    constructor() {
      contexts.push(this);
    }
    createBuffer(): Buf {
      return { name: "noise", getChannelData: () => new Float32Array(16) };
    }
    createBufferSource = source;
    createOscillator = source;
    createGain() {
      const n = new Node();
      n.gain.value = 1;
      return n;
    }
    createBiquadFilter() {
      const n = new Node();
      n.gain = undefined as never;
      return n;
    }
    async decodeAudioData(name: string) {
      return { name };
    }
    async suspend() {
      this.state = "suspended";
    }
    async resume() {
      this.state = "running";
      this.resumes++;
    }
  }

  Object.assign(globalThis, {
    document,
    AudioContext: FakeContext,
    addEventListener: (type: string, f: () => void) => {
      on[type] = f;
    },
    fetch: (url: string) =>
      new Promise((resolve) => {
        const name = url.replace("audio/", "");
        fetched.push(name);
        files[name] = () =>
          resolve({ ok: true, arrayBuffer: async () => name });
      }),
  });
  const mod = (await import(
    `../src/audio.ts?copy=${++copies}`
  )) as typeof import("../src/audio.ts");

  /** The level a source is heard at: the last target (or value) of the gain it goes through. */
  const level = (s: Node) => {
    for (let n = s.out; n; n = n.out)
      if (n.gain) return n.gain.target ?? n.gain.value;
    return 0;
  };
  /** Looping sources of a buffer that are still running. */
  const playing = (name: string) =>
    sources.filter(
      (s) => s.loop && s.started && !s.stopped && s.buffer?.name === name,
    );
  return {
    ...mod,
    sources,
    contexts,
    fetched,
    playing,
    level,
    touch: () => on.pointerdown(),
    hide: (hidden: boolean) => {
      document.hidden = hidden;
      on.visibilitychange?.();
    },
    /** Lets the fetch of the given files succeed (they must have been asked for). */
    arrive: async (...names: string[]) => {
      for (const n of names) files[n]();
      await new Promise((r) => setImmediate(r));
    },
    /** Levels of the running crowd beds, noise or recording. */
    crowd: () => [...playing("noise"), ...playing("crowd.ogg")].map(level),
  };
}

// --- the crowd is heard only in a match ---

test("the crowd is heard only in a match: not before the first one, not after it, again in the next", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive("crowd.ogg");
  a.menuMusic(true);
  a.crowdLevel(null);
  assert.deepEqual(a.crowd(), [], "nothing in the menu before the first match");
  a.crowdLevel(0);
  assert.deepEqual(a.crowd(), [0.25]);
  a.crowdLevel(null);
  assert.deepEqual(a.crowd(), [0]);
  a.crowdLevel(0);
  assert.deepEqual(a.crowd(), [0.25]);
});

// --- a slow connection ---

test("a match that starts before the recording plays quiet noise, replaced by the recording once it arrives", async (t) => {
  const a = await boot(t);
  a.touch();
  a.crowdLevel(1);
  assert.equal(a.playing("noise").length, 1);
  assert.ok(
    Math.abs(a.crowd()[0] - 0.09) < 1e-9,
    "even at its loudest the noise is far below the recording",
  );
  a.crowdLevel(0);
  assert.deepEqual(a.crowd(), [0.02]);
  await a.arrive("crowd.ogg");
  assert.equal(a.playing("noise").length, 0);
  assert.equal(a.playing("crowd.ogg").length, 1);
  assert.deepEqual(a.crowd(), [0.25]);
});

test("a recording that arrives after the match was left starts nothing audible", async (t) => {
  const a = await boot(t);
  a.touch();
  a.crowdLevel(0.5);
  a.crowdLevel(null);
  await a.arrive("crowd.ogg");
  assert.deepEqual(
    a.crowd().filter((v) => v > 0),
    [],
  );
  a.crowdLevel(0);
  assert.deepEqual(a.crowd(), [0.25], "the next match gets the recording");
  assert.equal(a.playing("noise").length, 0);
});

// --- the page in the background ---

test("in the background the sound is suspended and nothing starts or resumes it", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive(
    "kick.ogg",
    "kick2.ogg",
    "whistle.ogg",
    "goal.ogg",
    "crowd.ogg",
    "menu.ogg",
    "slide.ogg",
    "net.ogg",
    "catch.ogg",
    "groan.ogg",
    "clap.ogg",
  );
  a.crowdLevel(0);
  a.hide(true);
  const ctx = a.contexts[0],
    before = a.sources.length;
  assert.equal(ctx.state, "suspended");
  a.kick(1);
  a.whistle(3);
  a.cheer();
  a.groan();
  a.slide();
  a.net();
  a.keeperCatch();
  a.clap();
  a.stopClap();
  a.post(1);
  a.crowdLevel(0.5);
  a.menuMusic(true);
  t.mock.timers.tick(2000);
  assert.equal(a.sources.length, before);
  assert.equal(ctx.resumes, 0);
  assert.equal(ctx.state, "suspended");
});

test("back from the background the crowd returns at the last level and the menu music only if wanted", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive("crowd.ogg", "menu.ogg");
  a.crowdLevel(0);
  a.hide(true);
  a.hide(false);
  assert.equal(a.contexts[0].state, "running");
  assert.deepEqual(a.crowd(), [0.25]);
  assert.equal(a.playing("menu.ogg").length, 0, "no music in a match");
  a.hide(true);
  a.crowdLevel(null);
  a.menuMusic(true); // the match was left while hidden
  assert.equal(a.playing("menu.ogg").length, 0);
  a.hide(false);
  assert.equal(a.playing("menu.ogg").length, 1);
  assert.deepEqual(a.crowd(), [0]);
});

test("the synthesised tune stops in the background and starts again on return", async (t) => {
  const a = await boot(t);
  a.touch();
  a.menuMusic(true);
  a.hide(true);
  const before = a.sources.length;
  t.mock.timers.tick(2000);
  assert.equal(a.sources.length, before, "no notes pile up");
  assert.equal(a.contexts[0].resumes, 0);
  a.hide(false);
  assert.ok(a.sources.length > before);
});

test("a recording that arrives in the background starts only on return", async (t) => {
  const a = await boot(t);
  a.touch();
  a.crowdLevel(0);
  a.hide(true);
  await a.arrive("crowd.ogg");
  assert.equal(a.playing("crowd.ogg").length, 0);
  assert.equal(a.contexts[0].state, "suspended");
  a.hide(false);
  assert.equal(a.playing("noise").length, 0);
  assert.deepEqual(a.crowd(), [0.25]);
});

test("going to the background before the first touch breaks nothing", async (t) => {
  const a = await boot(t);
  a.hide(true);
  a.menuMusic(true);
  a.kick(1);
  a.whistle();
  a.crowdLevel(null);
  a.hide(false);
  assert.equal(a.contexts.length, 0);
  a.touch();
  await a.arrive("menu.ogg");
  assert.equal(a.playing("menu.ogg").length, 1);
});

// --- what the app asks of the crowd ---

// main.ts needs a canvas and the whole game, so all its imports are replaced by stubs
// and the crowd levels it asks for are recorded.
const asked: (number | null)[] = [];
const STUBS: Record<string, string> = {
  "./sim.ts": "export const step = () => {}, TICK_HZ = 60;",
  "./input.ts": "export class Controls { reset() {} }",
  "./render.ts": "export const render = () => {}, setZoom = () => {};",
  "./match.ts": `export class MatchRun {
    s = { phase: 'play', paused: false }; highlights = [];
    constructor(spec) { this.spec = spec; }
    update() { globalThis.asked.push(0.2); } // a match asks for its crowd while it steps
  }`,
  "./store.ts": "export const addHighlights = () => {}, options = () => ({});",
  "./ui.ts": "export const show = () => {}, toast = () => {};",
  "./audio.ts":
    "export const audio = {}, menuMusic = () => {}, crowdLevel = (v) => globalThis.asked.push(v);",
  "./screens.ts":
    "export const mainMenu = () => {}, fullTime = () => {}, message = () => {}, pauseMenu = () => {};",
  "./i18n.ts": "export const t = (s) => s;",
  "./voice.ts": "export class Voice {}",
};

async function app(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hooks = registerHooks({
    resolve: (spec, context, next) =>
      context.parentURL?.includes("/src/main.ts") && STUBS[spec]
        ? {
            url: `data:text/javascript,${encodeURIComponent(STUBS[spec])}`,
            shortCircuit: true,
          }
        : next(spec, context),
    load: (url, context, next) => {
      const r = next(url, context);
      // Vite's import.meta.env does not exist in Node.
      return url.includes("/src/main.ts")
        ? { ...r, source: `import.meta.env = {};${r.source}` }
        : r;
    },
  });
  t.after(() => hooks.deregister());
  let instance: any;
  const canvas = { getContext: () => ({}), addEventListener: () => {} };
  Object.assign(globalThis, {
    asked,
    addEventListener: () => {},
    requestAnimationFrame: () => 0,
    location: { search: "?debug", hostname: "localhost" },
    document: { querySelector: () => canvas, documentElement: {} },
    innerWidth: 800,
    innerHeight: 400,
    devicePixelRatio: 1,
  });
  await import(`../src/main.ts?copy=${++copies}`);
  instance = (globalThis as any).kickabout.app;
  const start = (net?: object) => instance.startMatch({ humans: [1, 0], net });
  const tick = () => {
    instance.tick(16);
    return asked.at(-1);
  };
  return { app: instance, start, tick };
}

test("the app silences the crowd in the menu", async (t) => {
  const { app: a, start, tick } = await app(t);
  assert.equal(asked.at(-1), null, "on start");
  start();
  assert.equal(tick(), 0.2);
  a.quitMatch();
  assert.equal(asked.at(-1), null);
});

test("the app silences the crowd at full time and after a lost connection, also while the match still steps", async (t) => {
  const { app: a, start, tick } = await app(t);
  start();
  a.run.s.phase = "end";
  assert.equal(tick(), null);
  assert.equal(tick(), null, "the next ticks of a finished online match too");
  start();
  assert.equal(tick(), 0.2, "the next match brings it back");
  start({ status: "closed", close: () => {} });
  assert.equal(tick(), null);
  assert.equal(tick(), null);
});

// --- the recordings ---

test("every recording in public/audio is loaded by the game and credited, and nothing else is", async (t) => {
  const a = await boot(t);
  a.touch();
  const dir = readdirSync(new URL("../public/audio/", import.meta.url))
    .filter((f) => f.endsWith(".ogg"))
    .sort();
  const credits = readFileSync(
    new URL("../public/audio/CREDITS.md", import.meta.url),
    "utf8",
  );
  assert.deepEqual([...a.fetched].sort(), dir);
  assert.deepEqual(
    [...credits.matchAll(/^\| (\S+\.ogg) \|/gm)].map((m) => m[1]).sort(),
    dir,
  );
});

for (const which of ["sound", "music"] as const) {
  test(`with both switches off at the first touch, switching ${which} on later loads the recordings once`, async (t) => {
    const a = await boot(t);
    a.audio.sound = a.audio.music = false;
    a.touch();
    a.crowdLevel(0);
    a.menuMusic(true);
    assert.deepEqual([a.contexts.length, a.fetched.length], [0, 0]);
    a.audio[which] = true;
    if (which === "sound") a.crowdLevel(0);
    else a.menuMusic(true);
    const all = a.fetched.length;
    assert.equal(all, 11);
    a.touch();
    a.kick(1);
    a.crowdLevel(0.5);
    a.menuMusic(true);
    a.hide(true);
    a.hide(false);
    assert.equal(a.fetched.length, all);
  });
}

// --- the new sounds ---

const started = (a: Awaited<ReturnType<typeof boot>>, from: number) =>
  a.sources.slice(from).map((s) => s.buffer?.name);

test("slide, net, catch and groan each play their own recording", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive("slide.ogg", "net.ogg", "catch.ogg", "groan.ogg", "goal.ogg");
  a.slide();
  a.net();
  a.keeperCatch();
  a.groan();
  assert.deepEqual(started(a, 0), ["slide.ogg", "net.ogg", "catch.ogg", "groan.ogg"]);
});

test("without the recordings slide, net, catch and clapping are silent and the groan is synthesised", async (t) => {
  const a = await boot(t);
  a.touch();
  a.slide();
  a.net();
  a.keeperCatch();
  a.clap();
  a.stopClap();
  assert.equal(a.sources.length, 0);
  a.groan();
  assert.deepEqual(started(a, 0), ["noise"]);
});

test("the clapping is quieter during a voice chat", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive("clap.ogg");
  a.clap();
  a.audio.duck = 0.4;
  a.clap();
  const [loud, quiet] = a.sources.map(a.level);
  assert.equal(loud, 0.15);
  assert.ok(Math.abs(quiet - 0.06) < 1e-9);
});

test("the clapping fades out when told to and when the match is left, not on a new crowd level", async (t) => {
  const a = await boot(t);
  a.touch();
  await a.arrive("clap.ogg");
  for (const stop of [() => a.stopClap(), () => a.crowdLevel(null)]) {
    a.clap();
    const clap = a.sources.filter((s) => s.buffer?.name === "clap.ogg").at(-1)!;
    a.crowdLevel(0.5);
    assert.deepEqual([clap.stopped, a.level(clap)], [false, 0.15]);
    stop();
    assert.deepEqual([clap.stopped, a.level(clap)], [true, 0]);
  }
});

// --- what a match asks to hear ---

/** A MatchRun whose calls to src/audio.ts are only written down. */
const heard: string[] = [];
const SFX = ["kick", "post", "whistle", "cheer", "slide", "net", "keeperCatch", "groan", "clap", "stopClap", "crowdLevel"];
async function matchModule() {
  const hooks = registerHooks({
    resolve: (spec, context, next) =>
      context.parentURL?.includes("/src/match.ts?heard") && spec === "./audio.ts"
        ? {
            url: `data:text/javascript,${encodeURIComponent(SFX.map((n) => `export const ${n} = () => globalThis.heard.push('${n}');`).join(""))}`,
            shortCircuit: true,
          }
        : next(spec, context),
  });
  Object.assign(globalThis, { heard });
  globalThis.addEventListener ??= () => {};
  const mod = (await import("../src/match.ts?heard" as string)) as typeof import("../src/match.ts");
  hooks.deregister();
  return mod.MatchRun;
}

const TICK = 1000 / 60;
async function computerMatch(seed: number, minutes = 5) {
  const Run = await matchModule();
  const info = { names: ["A", "B"], shorts: ["A", "B"], players: [[], []] } as unknown as MatchRun["info"];
  const setup = { teams: [teamSetup(TEAMS[0]), teamSetup(TEAMS[1])], minutes, extraTime: false, penalties: false, pitch: 4 };
  const run = new Run({ setup, info, seed, humans: [0, 0], autoReplay: false }, {} as never);
  /** One tick; returns what was asked to be heard in it. */
  const tick = () => {
    heard.length = 0;
    run.update(TICK);
    return [...heard];
  };
  return { run, tick };
}

const count = (calls: string[], name: string) => calls.filter((c) => c === name).length;
const inHands = (s: State) => s.ownerIdx === 0 && !s.noHands;

// The computer's keeper rarely takes the ball in his hands: these seeds have a catch.
for (const seed of [34, 43, 53]) {
  test(`computer match ${seed}: one sound per slide, goal, catch and miss, clapping now and then`, async (t) => {
    const { run, tick } = await computerMatch(seed);
    const total = { slide: 0, net: 0, groan: 0, keeperCatch: 0, clap: 0 };
    let open = 0,
      cut = 0,
      lastClap = -Infinity;
    while (run.s.phase !== "end") {
      const s = run.s;
      const slides = s.teams.flat().map((p) => p.slide);
      const held = inHands(s) ? s.ownerTeam : -1;
      const fouls = s.stats.fouls.reduce((a, b) => a + b),
        advantage = !!s.adv;
      const calls = tick();
      const event = s.eventFrame === s.frame ? s.event : "";
      // A foul on a slide's first tick ends the slide before anyone sees it; one whistled after an advantage was heard before.
      const cutShort = s.stats.fouls.reduce((a, b) => a + b) > fouls && !advantage && slides.every((n) => n === 0);
      if (cutShort) cut++;
      const want = {
        slide: +(cutShort || s.teams.flat().some((p, i) => slides[i] === 0 && p.slide === 18)),
        net: +(event === "goal"),
        groan: +(event === "parry" || event === "save" || event === "miss"),
        keeperCatch: +(inHands(s) && s.ownerTeam !== held && !stoppage(s)),
      };
      const at = `tick ${s.frame}, ${s.phase} ${event}`;
      for (const [name, n] of Object.entries(want)) assert.equal(count(calls, name), n, `${name} at ${at}`);
      const stop = s.paused || stoppage(s) || s.period === 4;
      assert.equal(count(calls, "stopClap"), +stop, `stopClap at ${at}`);
      if (!stop) open++;
      if (count(calls, "clap")) {
        assert.ok(!stop, at);
        assert.ok(open >= 20 * 60, `first clap after ${open} ticks of open play`);
        assert.ok(s.frame - lastClap >= 40 * 60, `${s.frame - lastClap} ticks after the last one`);
        assert.ok(Math.abs(s.ball.y - H / 2) <= H / 6, `ball at ${s.ball.y}, ${at}`);
        lastClap = s.frame;
      }
      for (const name of Object.keys(total) as (keyof typeof total)[]) total[name] += count(calls, name);
    }
    t.diagnostic(JSON.stringify({ ...total, cut }));
    if (seed === 34) assert.ok(cut > 0, "no slide that fouls at once in this match");
    for (const [name, n] of Object.entries(total)) assert.ok(n > 0, `no ${name} in this match`);
  });
}

test("a keeper who takes the ball with his feet is not heard to catch it", async () => {
  const { run } = await computerMatch(1);
  const s = run.s,
    sounds = () => {
      heard.length = 0;
      (run as any).sounds({ speed: 0, owner: -1, idx: -1 });
      return count(heard, "keeperCatch");
    };
  Object.assign(s, { phase: "play", set: null, ownerTeam: 0, ownerIdx: 0, noHands: true });
  assert.equal(sounds(), 0);
  s.noHands = false;
  assert.equal(sounds(), 1);
});

test("a keeper who has the ball for a goal kick is not heard to catch it", async () => {
  const { run, tick } = await computerMatch(34);
  const s = run.s;
  while (s.phase !== "play" || (s.set && !s.set.taken)) tick();
  const end = s.sides[0] === -1 ? 1 : 0; // the team defending y = 0
  Object.assign(s.ball, { x: W / 4, y: -5 * M, z: 0, vx: 0, vy: 0, vz: 0 });
  Object.assign(s, { ownerTeam: -1, ownerIdx: -1, lastTouch: 1 - end, lastIdx: 9, set: null });
  let held = 0,
    goalKick = false;
  for (let i = 0; i < 1000 && !(held && s.ownerIdx !== 0); i++) {
    assert.ok(!tick().includes("keeperCatch"), `tick ${s.frame}, ${s.phase}`);
    if (s.ownerIdx === 0) held++;
    if (s.set?.type === "goalkick") goalKick = true;
  }
  assert.ok(goalKick);
  assert.ok(held > 0 && s.ownerIdx !== 0, "he had it and took the kick");
});

test("clapping only in open play with the ball in the middle third, never in a shoot-out", async () => {
  const { run } = await computerMatch(1);
  const s = run.s;
  const clapsWith = (change: Partial<State>, y = H / 2) => {
    Object.assign(s, { phase: "play", period: 0, paused: false, set: null }, change);
    s.ball.y = y;
    (run as any).clapIn = 1;
    heard.length = 0;
    (run as any).sounds({ speed: 0, owner: -1, idx: -1 });
    return [count(heard, "clap"), count(heard, "stopClap")];
  };
  assert.deepEqual(clapsWith({}), [1, 0]);
  assert.deepEqual(clapsWith({}, H / 2 + H / 6), [1, 0], "edge of the middle third");
  assert.deepEqual(clapsWith({}, H / 2 + H / 6 + 1), [0, 0]);
  assert.deepEqual(clapsWith({}, H / 2 - H / 6 - 1), [0, 0]);
  assert.deepEqual(clapsWith({ period: 4 }), [0, 1]);
  assert.deepEqual(clapsWith({ paused: true }), [0, 1]);
  for (const phase of ["goal", "out", "half", "kickoff", "shootout", "end"] as const)
    assert.deepEqual(clapsWith({ phase }), [0, 1], phase);
});

test("a clap that is due waits until two seconds after a stoppage", async () => {
  const { run, tick } = await computerMatch(34);
  while (tick() && !stoppage(run.s));
  (run as any).clapIn = 0;
  let open = 0;
  for (let i = 0; i < 1200; i++) {
    const clapped = count(tick(), "clap");
    open = stoppage(run.s) ? 0 : open + 1;
    if (clapped) return assert.ok(open >= 120, `after ${open} ticks`);
  }
  assert.fail("no clap");
});

for (const [first, what] of [["slide", "a man starts a slide"], ["keeperCatch", "a keeper catches"]]) {
  test(`nothing repeats in a paused match, paused as ${what}`, async () => {
    const { run, tick } = await computerMatch(34);
    while (!tick().includes(first)) assert.notEqual(run.s.phase, "end");
    run.togglePause();
    for (let i = 0; i < 120; i++)
      assert.deepEqual(
        tick().filter((c) => c !== "stopClap" && c !== "crowdLevel"),
        [],
      );
    assert.ok(run.s.paused);
    if (first === "slide") assert.ok(run.s.teams.flat().some((p) => p.slide === 18), "frozen mid-slide");
    run.togglePause();
    assert.ok(!tick().includes(first), "again after the pause");
  });
}

test("the match is the same with sound and without", async () => {
  const loud = await computerMatch(34, 2),
    quiet = await computerMatch(34, 2);
  (quiet.run as any).sounds = () => {};
  let claps = 0;
  while (loud.run.s.phase !== "end") {
    claps += count(loud.tick(), "clap");
    quiet.tick();
  }
  assert.ok(claps > 0);
  assert.deepEqual(loud.run.s, quiet.run.s);
});

test("a spectator back from the background hears the last second, not everything he missed at once", async () => {
  const { run } = await computerMatch(34);
  const missed = 60 * 60; // a minute of frames that came while the page was hidden
  const theirs = structuredClone(run.s);
  const frames = new Map<number, [number, number]>();
  for (let i = 0; i < missed; i++) {
    const words: [number, number] = [cpuInput(theirs, 0), cpuInput(theirs, 1)];
    frames.set(theirs.frame, words);
    step(theirs, words);
  }
  (run as any).controls = { bits: () => 0 };
  Object.assign(run.spec, { watch: true, net: { side: 0, delay: 12, frames, input() {}, check() {} } });
  heard.length = 0;
  run.update(250);
  assert.ok(run.s.frame > missed - 15, `caught up to frame ${run.s.frame}`);
  assert.ok(count(heard, "crowdLevel") <= 4, "a level every 15 frames, for one second");
  assert.ok(count(heard, "kick") <= 5, `${count(heard, "kick")} kicks at once`);
  while (frames.size) run.update(TICK);
  assert.deepEqual(run.s, theirs, "the match itself misses nothing");
});
