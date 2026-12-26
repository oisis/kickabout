import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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
