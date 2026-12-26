// Deterministic match simulation. All state is plain integers (1 m = M units,
// 60 ticks/s) and step() is the only mutator, so the same setup, seed and per-tick
// input words replay the same match on any device. Lockstep multiplayer, replays
// and highlights rely on that contract; keep floats and wall-clock time out of here.

export const TICK_HZ = 60;
export const M = 1024;
export const W = 68 * M;
export const H = 105 * M;
export const GOAL_HALF = 3748; // 7.32 m goal
export const CROSSBAR = 2499; // 2.44 m
export const BOX_HALF = 20644;
export const BOX_DEPTH = 16896;
export const AREA_HALF = 9380;
export const AREA_DEPTH = 5632;
export const CIRCLE_R = 9370;
export const PEN_SPOT = 11264;
export const BALL_R = 312; // the ball as drawn on the ground (render.ts), outline included
export const LINE_HALF = 61; // half the width of a drawn pitch line
/** Posts and crossbar are round, this thick (12 cm, like the line); GOAL_HALF and CROSSBAR are their inner faces. */
export const POST_R = LINE_HALF;
/** How far past a line's coordinate the centre is when the whole ball is over its outer edge (Laws 9, 10). */
const OUT = LINE_HALF + BALL_R;

// Input word: bits 0-4 controls, 5-7 command, 8-15 and 16-23 command arguments.
export const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8, KICK = 16;
export const CMD_PAUSE = 1, CMD_SUB = 2, CMD_TACTIC = 3;
/** Bump whenever the same inputs give a different match: online players (and the server's copy) must agree. */
export const SIM_VERSION = 5;
/** Online players send a hash of their state every this many frames (the server ignores any other). */
export const HASH_EVERY = 120;
export const cmd = (c: number, a = 0, b = 0) => (c << 5) | (a << 8) | (b << 16);

export interface Skills { pos: number; pa: number; sh: number; he: number; ta: number; co: number; sp: number; gk: number }

// Formation slots: [x across 0..1000, depth from own goal 0..1000]. Slot 0 = keeper, slot 10 = striker.
export const FORMATIONS: { name: string; pos: number[][] }[] = [
  { name: '4-4-2', pos: [[500, 0], [150, 220], [380, 190], [620, 190], [850, 220], [150, 450], [380, 420], [620, 420], [850, 450], [380, 650], [620, 650]] },
  { name: '5-4-1', pos: [[500, 0], [100, 240], [300, 200], [500, 180], [700, 200], [900, 240], [150, 440], [380, 420], [620, 420], [850, 440], [500, 650]] },
  { name: '4-5-1', pos: [[500, 0], [150, 220], [380, 190], [620, 190], [850, 220], [100, 450], [300, 430], [500, 400], [700, 430], [900, 450], [500, 650]] },
  { name: '5-3-2', pos: [[500, 0], [100, 240], [300, 200], [500, 180], [700, 200], [900, 240], [250, 430], [500, 410], [750, 430], [380, 650], [620, 650]] },
  { name: '3-5-2', pos: [[500, 0], [250, 200], [500, 180], [750, 200], [100, 450], [300, 430], [500, 400], [700, 430], [900, 450], [380, 650], [620, 650]] },
  { name: '4-3-3', pos: [[500, 0], [150, 220], [380, 190], [620, 190], [850, 220], [250, 430], [500, 410], [750, 430], [200, 660], [800, 660], [500, 680]] },
  { name: '4-2-4', pos: [[500, 0], [150, 220], [380, 190], [620, 190], [850, 220], [380, 420], [620, 420], [100, 640], [900, 640], [380, 680], [620, 680]] },
  { name: '5-2-3', pos: [[500, 0], [100, 240], [300, 200], [500, 180], [700, 200], [900, 240], [380, 430], [620, 430], [200, 660], [800, 660], [500, 680]] },
  { name: 'Libero', pos: [[500, 0], [500, 120], [200, 240], [500, 250], [800, 240], [150, 450], [380, 420], [620, 420], [850, 450], [380, 650], [620, 650]] },
];
/** Line of a formation slot: 0 keeper, 1 defence, 2 midfield, 3 attack. */
export const lineOf = (slot: number[], i: number) => (i === 0 ? 0 : slot[1] < 330 ? 1 : slot[1] < 600 ? 2 : 3);

// Pitch surfaces: rolling deceleration (1/SUB units per tick²; 300 is 4.1 m/s²), bounce %, run speed %, grip % (velocity response),
// bite % (horizontal speed a hard touch-down costs a flying ball).
export const PITCHES = [
  { name: 'Zamarznięta', roll: 160, bounce: 62, run: 96, grip: 22, bite: 6 },
  { name: 'Błotnista', roll: 580, bounce: 28, run: 86, grip: 70, bite: 25 },
  { name: 'Mokra', roll: 220, bounce: 40, run: 96, grip: 55, bite: 10 },
  { name: 'Miękka', roll: 400, bounce: 38, run: 95, grip: 90, bite: 22 },
  { name: 'Normalna', roll: 300, bounce: 45, run: 100, grip: 100, bite: 18 },
  { name: 'Sucha', roll: 270, bounce: 52, run: 100, grip: 100, bite: 16 },
  { name: 'Twarda', roll: 240, bounce: 60, run: 101, grip: 100, bite: 14 },
];

export interface TeamSetup { squad: Skills[]; lineup: number[]; tactics: number[][][]; tactic: number }
export interface MatchSetup {
  teams: TeamSetup[];
  minutes: number; // real minutes for 90 game minutes
  extraTime: boolean;
  penalties: boolean; // shootout when still level
  pitch: number;
  /** Second leg of a two-legged tie: first-leg goals per team (this match's order) and away-goals rule. */
  tie?: { agg: number[]; awayGoals: boolean };
}

export interface Player extends Skills {
  n: number; // squad index
  x: number; y: number;
  vx: number; vy: number; // wanted velocity
  ax: number; ay: number; // actual velocity (pitch grip blends towards wanted)
  fx: number; fy: number; // facing ×1000
  slide: number; down: number; cool: number;
  played?: boolean; // this slide has played the ball: running on into a man is no foul
  fell: number; // 1 = knocked over (lies head first), 0 = getting up after own slide (feet first)
  yel: number; off: number; // yellow cards, sent off
  subbed?: boolean; // came on as a substitute
}
export interface Ball {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** What a rolling or flying ball has over `x`, `y`, `vx`, `vy`, in 1/SUB units: drag must not round away. */
  xf?: number; yf?: number; vxf?: number; vyf?: number;
}
export interface Goal { t: number; n: number; min: number; og: number; pen: number }
/** A booking: team, squad number, minute; red = sent off (second = after a second yellow). */
export interface Card { t: number; n: number; min: number; red: number; second: number }
export type Phase = 'kickoff' | 'play' | 'out' | 'goal' | 'half' | 'shootout' | 'end';
export type RestartType = 'throw' | 'corner' | 'goalkick' | 'free' | 'penalty';

export interface State {
  frame: number;
  tick: number; // match clock, runs only in play
  rng: number;
  regTicks: number; extraTime: boolean; penalties: boolean; pitch: number;
  tie: { agg: number[]; awayGoals: boolean } | null;
  period: number; // 0,1 halves, 2,3 extra time, 4 shootout
  sides: number[]; // attack direction per team: -1 = towards y = 0
  firstKickoff: number;
  phase: Phase;
  timer: number;
  kickoffTeam: number;
  restart: { type: RestartType; team: number; idx: number; x: number; y: number; indirect?: boolean } | null;
  /** The last kick-off or restart: waiting for its kick (`wait` frames so far), then `taken` until another player touches the ball. */
  set?: { type: RestartType | 'kickoff'; team: number; idx: number; x: number; y: number; wait: number; taken: number; indirect?: boolean } | null;
  /** Penalty in progress; `dive` is the side the keeper guesses at the kick (-1, 0, 1); `wait` frames before it. */
  pk: { team: number; idx: number; kicked: number; t: number; dive: number; wait: number } | null;
  so: { goals: number[]; taken: number[]; turn: number } | null; // shootout
  score: number[];
  teams: Player[][];
  ball: Ball;
  ownerTeam: number; ownerIdx: number; // -1 = loose ball
  lastTouch: number; lastIdx: number;
  /** The last touch was a kick, a throw-in or the keeper's release, or he has it at his feet: `lastTouch`'s keeper may not handle it (Law 12). */
  noHands?: boolean;
  controlled: number[];
  prevInput: number[];
  hold: number[];
  keeperHold: number;
  /** Frames left in which only the keeper's team may take the ball he just threw or kicked. */
  release: number;
  paused: boolean;
  squads: Skills[][];
  bench: number[][];
  /** Substitutions (IFAB Law 3): 5 players in at most 3 stoppages; half-time is free; extra time adds one of each. */
  subsLeft: number[];
  subWindows: number[];
  /** Match clock of each team's last substitution stoppage: more subs in the same stoppage share it. */
  subTick: number[];
  /** Changes asked for in open play, per team [slot, squad index]: made at the next stoppage. */
  pending?: [number, number][][];
  tactics: number[][][][];
  tactic: number[];
  stats: { shots: number[]; onTarget: number[]; corners: number[]; fouls: number[]; yellow: number[]; red: number[]; poss: number[]; goals: Goal[]; cards: Card[]; offsides?: number[] };
  /** Aftertouch window after a kick: the kicking team's stick bends or lifts the ball. */
  after: { team: number; ticks: number } | null;
  event: EventCode | '';
  eventFrame: number;
  /** A penalty kicked and not yet completed: a period does not end meanwhile. */
  penaltyKick?: { team: number; idx: number } | null;
  /** Whose shot the keeper last touched: a goal in off him is still the shooter's. */
  shot?: { team: number; idx: number } | null;
  /** Bit i: player i of `offsideTeam` was in an offside position when a team-mate last played the ball. */
  offside?: number;
  /** y of the offside line as last judged, and the line and attacking team of the last offside whistle (render.ts). */
  judgedLine?: number;
  offsideCall?: { team: number; y: number };
  /** Stays through a keeper's parry or block; only a deliberate play by the other side ends the judgement. */
  offsideTeam?: number;
  /** Whom the last pass was aimed at, or -1. */
  passTo?: number;
  /** Advantage (Law 5): man `i` of team `t` took down man `v`, who has just seen his side shoot; no goal, and the foul is given after all. */
  adv?: { t: number; i: number; v: number } | null;
  /** Frame of the last heavy first touch. */
  touched?: number;
  /** Ticks the ball has been at the owner's feet: the rhythm of his touches. */
  stride?: number;
  /** Frame on which the ball last struck a post or the bar. */
  frameHit?: number;
  /** Whom each man marks ([team][slot], the opponent's slot or -1): kept so that marks do not flicker. */
  marks?: number[][];
  /** Where each supporting man has moved from his formation spot, an index into SPOTS ([team * 11 + slot]). */
  support?: number[];
}
/** Language-neutral match events; the UI translates them. */
export type EventCode = 'goal' | 'miss' | 'save' | 'parry' | 'foul' | 'free' | 'penalty' | 'yellow' | 'red' | 'throw' | 'corner' | 'goalkick' | 'half' | 'et' | 'shootout' | 'end' | 'sub' | 'offside';

const div = (a: number, b: number) => Math.trunc(a / b);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const isqrt = (n: number) => Math.floor(Math.sqrt(n));
const dist2 = (p: { x: number; y: number }, x: number, y: number) => (p.x - x) ** 2 + (p.y - y) ** 2;
export const atk = (s: State, t: number) => s.sides[t];
export const ownGoalY = (s: State, t: number) => (s.sides[t] === -1 ? H : 0);
/** Parts of a unit in the loose ball's sub-unit remainders. */
const SUB = 256;
const NO_REST = { xf: 0, yf: 0, vxf: 0, vyf: 0 };
/** A pass is struck to reach its man at about this speed (6 m/s); no pass is struck harder than PASS_TOP. */
const PASS_ARRIVE = 100, PASS_TOP = 460;
/** Off a post or the bar: the ball keeps this much of its speed (%); its move is swept in steps of at most SWEEP. */
const FRAME_KEEP = 65, SWEEP = 128, HIT_R = BALL_R + POST_R;
/** A touch-down this hard (vertical units per tick) or harder costs the whole `bite`; softer ones in proportion. */
const HARD_LANDING = 64;
/** Ticks from standing to full speed (0.35 s) on a pitch with full grip; braking is half as quick again. */
const ACCEL_TICKS = 21;
/** Two men on their feet come no nearer than this (0.5 m). A push never makes a man cover more in a tick than he ran himself, or SHOVE: no jumps. */
const BODY = 512, SHOVE = 32;
/** A ball faster than this (11.7 m/s) is not taken dead: it comes off the foot or body first. */
const CLEAN = 200;
/** Dribbling: the ball is pushed ahead over TOUCH_OUT ticks and caught up with over the rest of TOUCH. */
const TOUCH = 24, TOUCH_OUT = 8;
const GRAVITY = 3, REACH = 520, PASS_MAX_HOLD = 9, STRIKER = 10;
/** How near a slide must come to take a man down: the man with the ball, any other (less, so chasing stays clean). */
const HIT_OWNER = 500, HIT_MAN = 400;
/** An obvious chance (Law 12): this near the goal line, and no covering man nearer it this close across the pitch. */
export const DOGSO_DEPTH = 30 * M, DOGSO_COVER = 15 * M;
/** Events that put a word on the screen (render.ts), and for how many frames. */
export const LABELLED: readonly (EventCode | '')[] = ['goal', 'foul', 'free', 'penalty', 'yellow', 'red', 'offside', 'sub', 'et', 'shootout', 'half', 'end'];
const EVENT_SHOWN = 90;
const RESTART_WAIT = 5 * TICK_HZ;
const LEGAL_WAIT = 3 * TICK_HZ; // longest extra pause for the taker to reach the ball and opponents to walk away
const LEGAL_PAD = 200; // walking targets lie this far inside the legal zone: steer() stops 160 short
const ONSIDE_MARGIN = M / 2, FORWARD_MARGIN = 2 * M; // how far behind the offside line a man waits
/** The defensive line: LINE_STEP % of the ball's distance from the goal line, between LINE_MIN (in front of the keeper) and LINE_MAX. */
const LINE_STEP = 40, LINE_MIN = 13 * M / 2, LINE_MAX = 45 * M, MID_GAP = 7 * M;
/** Marking: attackers this near the goal line are picked up, this far goal-side of them (less in the area); a man keeps his mark unless another is MARK_KEEP nearer. */
const MARK_DEPTH = 24 * M, MARK_LOOSE = 4 * M, MARK_TIGHT = M, MARK_KEEP = 4 * M;
/** The second man waits this far goal-side of the ball while the first, within PRESS_NEAR of it, is not beaten. */
const COVER_GAP = 9 * M, PRESS_NEAR = 4 * M;
/** A supporting man looks for room this far round his formation spot, each in turn every SUPPORT_EVERY ticks. */
const SPOTS = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, 5], [5, -5], [-5, -5], [12, 0], [-12, 0], [0, -12], [9, -9], [-9, -9]].map(([x, y]) => [x * M, y * M]);
const SUPPORT_EVERY = 16;
const LINE_WIDTH = M / 4; // this close to the goal line a man stands on it
const KEEPER_LINE = 120; // a ball the keeper plays stays at least this far inside a goal line
/** Opponents' distance from the ball at a restart (Laws 13-15, 17: a corner counts from the 1 m arc). */
const KEEP_AWAY = { free: CIRCLE_R, corner: CIRCLE_R + M, throw: 2 * M, penalty: CIRCLE_R };
/** A throw-in: the ball leaves the hands at HAND_Z and lands at most THROW_REACH away, THROW_MAX with a long press. */
const HAND_Z = 2500, THROW_REACH = 20 * M, THROW_MAX = 28 * M, THROW_SPACE = 12 * M, CHEST = 1800;
const LEAVE = 4 * M; // an offside man leaves the ball to an onside team-mate this near it
const GOAL_BOUND = TICK_HZ * 3 / 2; // how far ahead a ball counts as going in
const LINE_AIM = 125; // smallest part (‰) of a kick from a boundary line that points away from it, into the pitch
const AFTERTOUCH_TICKS = 24, CURVE = 22, LIFT = 3; // 0.4 s window; sideways bend ‰ of speed per tick; lift/dip per tick

function rnd(s: State, n: number): number {
  let x = s.rng;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  s.rng = x >>> 0;
  return s.rng % n;
}

/** Unit vector (×1000) for the direction bits of an input word. */
export function dirVec(bits: number): [number, number] {
  const x = (bits & RIGHT ? 1 : 0) - (bits & LEFT ? 1 : 0);
  const y = (bits & DOWN ? 1 : 0) - (bits & UP ? 1 : 0);
  const k = x && y ? 707 : 1000;
  return [x * k, y * k];
}

/** Nearest of the 8 directions as input bits (0 inside the dead zone). */
export function vecBits(dx: number, dy: number, dead: number): number {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax <= dead && ay <= dead) return 0;
  let b = 0;
  if (ax * 1000 > 414 * ay) b |= dx < 0 ? LEFT : RIGHT;
  if (ay * 1000 > 414 * ax) b |= dy < 0 ? UP : DOWN;
  return b;
}

const runSpeed = (s: State, p: Player) => div((88 + p.sp * 5) * PITCHES[s.pitch].run, 100);
const dribbleSpeed = (s: State, p: Player) => div(runSpeed(s, p) * (80 + p.co * 2), 100);

/** The speed at which a ball rolls `d` and still has `end` left. */
const rollSpeed = (s: State, d: number, end: number) => isqrt(end * end + div(2 * PITCHES[s.pitch].roll * d, SUB));
/** How far a ball rolling at `v` gets in `ticks`, if it does not stop first. */
function rollDist(s: State, v: number, ticks: number): number {
  const a = PITCHES[s.pitch].roll, t = Math.min(ticks, div(v * SUB, a));
  return v * t - div(a * t * t, 2 * SUB);
}

export function newMatch(seed: number, setup: MatchSetup): State {
  const s: State = {
    frame: 0, tick: 0, rng: seed >>> 0 || 1,
    regTicks: setup.minutes * 60 * TICK_HZ, extraTime: setup.extraTime, penalties: setup.penalties, pitch: setup.pitch,
    tie: setup.tie ?? null,
    period: 0, sides: [-1, 1], firstKickoff: 0, phase: 'kickoff', timer: 0, kickoffTeam: 0,
    restart: null, pk: null, so: null, score: [0, 0], teams: [],
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
    ownerTeam: -1, ownerIdx: -1, lastTouch: 0, lastIdx: STRIKER, controlled: [STRIKER, STRIKER],
    prevInput: [0, 0], hold: [0, 0], keeperHold: 0, release: 0, paused: false,
    squads: setup.teams.map((t) => t.squad.map((p) => ({ ...p }))),
    bench: setup.teams.map((t) => t.squad.map((_, i) => i).filter((i) => !t.lineup.includes(i))),
    subsLeft: [5, 5], subWindows: [3, 3], subTick: [-1, -1],
    tactics: setup.teams.map((t) => t.tactics),
    tactic: setup.teams.map((t) => t.tactic),
    stats: { shots: [0, 0], onTarget: [0, 0], corners: [0, 0], fouls: [0, 0], yellow: [0, 0], red: [0, 0], poss: [0, 0], goals: [], cards: [] },
    after: null, event: '', eventFrame: 0,
  };
  s.teams = setup.teams.map((t, ti) => t.lineup.map((n) => ({
    ...s.squads[ti][n], n, x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, fx: 0, fy: 0, slide: 0, down: 0, fell: 0, cool: 0, yel: 0, off: 0,
  })));
  s.firstKickoff = rnd(s, 2);
  startPeriod(s, 0);
  return s;
}

/** Game minute shown on the clock (90 regular, up to 120 with extra time). */
export function minute(s: State): number {
  const r = s.regTicks;
  return s.tick <= r ? Math.floor((s.tick * 90) / r) : 90 + Math.floor(((s.tick - r) * 90) / r);
}

export function step(s: State, inputs: readonly number[]): void {
  s.frame++;
  commands(s, inputs);
  makeSubs(s);
  if (!s.paused && s.phase !== 'end') {
    if (s.phase === 'play') live(s, inputs);
    else deadBall(s);
  }
  s.prevInput = [inputs[0] & 31, inputs[1] & 31];
}

/** The ball is out of play or waits for its kick. */
export const stoppage = (s: State) => s.phase !== 'play' || restartWaits(s);
/** No changes for the shoot-out, nor in the pause before it, nor after the match. */
export const noMoreSubs = (s: State) => s.period === 4 || (s.period === 3 && s.phase === 'half') || s.phase === 'end';

/** A substitution now opens a new stoppage (half-time and the start of a half are free; more subs in one stoppage share it). */
function subUsesWindow(s: State, t: number): boolean {
  const r = s.regTicks, free = s.phase === 'half' || (s.phase === 'kickoff' && [0, r >> 1, r, r + div(r, 6)].includes(s.tick));
  return !free && s.subTick[t] !== s.tick;
}

/** Whether team t may bring a player on right now (IFAB Law 3). */
export function subAllowed(s: State, t: number): boolean {
  return s.subsLeft[t] > 0 && (s.subWindows[t] > 0 || !subUsesWindow(s, t));
}

function commands(s: State, inputs: readonly number[]) {
  for (let t = 0; t < 2; t++) {
    const w = inputs[t] | 0, c = (w >> 5) & 7, a = (w >> 8) & 255, b = (w >> 16) & 255;
    if (c === CMD_PAUSE) { s.paused = !s.paused; continue; }
    if (s.phase === 'end') continue;
    if (c === CMD_TACTIC && a < s.tactics[t].length) s.tactic[t] = a;
    if (c === CMD_SUB && a < 11 && s.bench[t].includes(b) && !s.teams[t][a].off && !noMoreSubs(s)) askSub(s, t, a, b);
  }
}

/** The same pair again takes it back; a new choice for the same slot or bench man replaces the old one. */
function askSub(s: State, t: number, a: number, b: number) {
  const all = (s.pending ??= [[], []]), rest = all[t].filter(([x, y]) => x !== a && y !== b);
  if (!all[t].some(([x, y]) => x === a && y === b) && rest.length < s.subsLeft[t]) rest.push([a, b]);
  all[t] = rest;
}

/** IFAB Law 3: the changes asked for are made at a stoppage, what is no longer possible is dropped. */
function makeSubs(s: State) {
  if (!s.pending || (!stoppage(s) && !noMoreSubs(s))) return;
  if (!noMoreSubs(s)) s.pending.forEach((list, t) => list.forEach(([a, b]) => substitute(s, t, a, b)));
  s.pending = undefined;
}

function substitute(s: State, t: number, a: number, b: number) {
  const p = s.teams[t][a];
  if (p.off || !s.bench[t].includes(b) || !subAllowed(s, t)) return;
  if (subUsesWindow(s, t)) { s.subWindows[t]--; s.subTick[t] = s.tick; }
  Object.assign(p, s.squads[t][b], { n: b, yel: 0, down: 0, slide: 0, subbed: true });
  s.bench[t] = s.bench[t].filter((x) => x !== b);
  s.subsLeft[t]--;
  if (!LABELLED.includes(s.event) || s.frame - s.eventFrame >= EVENT_SHOWN) say(s, 'sub'); // a word still on screen stays
}

function say(s: State, text: EventCode) {
  s.event = text;
  s.eventFrame = s.frame;
}

const active = (p: Player) => !p.off;

/** A restart is live but not kicked yet: the ball lies still and the clock stands. */
export const restartWaits = (s: State) => !!s.set && !s.set.taken;
/** The taker may not play the ball again until another player has touched it. */
const barred = (s: State, t: number, i: number) => !!s.set?.taken && s.set.team === t && s.set.idx === i;

type Spot = NonNullable<State['restart']> | NonNullable<State['set']>;

/** Whether the legal zone applies to player i of team t: the opponents; at a penalty all but the taker and the keeper facing it. */
const held = (r: Spot, t: number, i: number) => (t === r.team ? r.type === 'penalty' && i !== r.idx : r.type !== 'penalty' || i > 0);

/** Whether a player the zone applies to may stand at (x, y); at a kick-off players stand still, so there is no limit here. */
function isLegal(s: State, r: Spot, x: number, y: number, pad = 0): boolean {
  if (r.type === 'kickoff') return true;
  const box = barredBox(s, r);
  if (box !== null && inBox(x, y, box, pad)) return false;
  if (r.type === 'goalkick') return true;
  if (r.type === 'penalty' && Math.abs(y - box!) <= PEN_SPOT + pad) return false; // behind the spot
  // At a free kick he may always stand on his own goal line between the posts.
  if (r.type === 'free' && Math.abs(y - ownGoalY(s, 1 - r.team)) <= LINE_WIDTH && Math.abs(x - W / 2) <= GOAL_HALF) return true;
  return dist2({ x, y }, r.x, r.y) >= (KEEP_AWAY[r.type] + pad) ** 2;
}

const inBox = (x: number, y: number, gy: number, pad: number) => Math.abs(x - W / 2) <= BOX_HALF + pad && Math.abs(y - gy) <= BOX_DEPTH + pad;
/**
 * Goal line of the closed penalty area, or null: the taker's at a goal kick and at a free kick from
 * inside it (Laws 13, 16), the one attacked at a penalty (Law 14).
 */
function barredBox(s: State, r: Spot): number | null {
  if (r.type === 'penalty') return ownGoalY(s, 1 - r.team);
  const gy = ownGoalY(s, r.team);
  return r.type === 'goalkick' || (r.type === 'free' && inBox(r.x, r.y, gy, 0)) ? gy : null;
}

/** (x, y) if legal, else the nearest legal spot, never further off the pitch than (x, y) is. */
function legalSpot(s: State, r: Spot, x: number, y: number, pad = 0): [number, number] {
  if (isLegal(s, r, x, y, pad)) return [x, y];
  const x0 = Math.min(x, 0), x1 = Math.max(x, W), y0 = Math.min(y, 0), y1 = Math.max(y, H);
  const spots: number[][] = [], xs = [x0, x1], ys = [y0, y1];
  const box = barredBox(s, r);
  if (box !== null) {
    const side = BOX_HALF + pad + 1, into = box ? -1 : 1;
    xs.push(W / 2 - side, W / 2 + side);
    spots.push([W / 2 - side, y], [W / 2 + side, y]);
    // The front of the area and, at a penalty, the line through the spot.
    for (const depth of r.type === 'penalty' ? [BOX_DEPTH, PEN_SPOT] : [BOX_DEPTH]) {
      const Y = box + into * (depth + pad + 1);
      ys.push(Y);
      spots.push([x, Y], [W / 2 - side, Y], [W / 2 + side, Y]);
    }
  }
  if (r.type !== 'kickoff' && r.type !== 'goalkick') {
    const R = KEEP_AWAY[r.type] + pad + 2; // 2 over: integer rounding must not leave him inside
    const dx = x - r.x, dy = y - r.y, d = isqrt(dx * dx + dy * dy);
    if (d) spots.push([r.x + div(dx * R, d), r.y + div(dy * R, d)]); // straight out
    spots.push([r.x - R, r.y], [r.x + R, r.y], [r.x, r.y - R], [r.x, r.y + R]); // he stands on the ball's spot
    // Where the circle meets a line: the way out for a man squeezed against it.
    for (const X of xs) if (Math.abs(X - r.x) <= R) { const h = isqrt(R * R - (X - r.x) ** 2) + 1; spots.push([X, r.y - h], [X, r.y + h]); }
    for (const Y of ys) if (Math.abs(Y - r.y) <= R) { const h = isqrt(R * R - (Y - r.y) ** 2) + 1; spots.push([r.x - h, Y], [r.x + h, Y]); }
  }
  if (r.type === 'free') { // the goal line: a walking target on it, a man pushed out no further than its edge
    const gy = ownGoalY(s, 1 - r.team), band = pad ? 0 : LINE_WIDTH;
    spots.push([clamp(x, W / 2 - GOAL_HALF, W / 2 + GOAL_HALF), clamp(y, gy - band, gy + band)]);
  }
  let best = [x, y], bd = Infinity;
  for (const [px, py] of spots) {
    const d = dist2({ x, y }, px, py);
    if (d < bd && px >= x0 && px <= x1 && py >= y0 && py <= y1 && isLegal(s, r, px, py, pad)) { bd = d; best = [px, py]; }
  }
  return [best[0], best[1]];
}

/** At a penalty the defending keeper stands on his goal line between the posts. */
const keeperOffLine = (s: State, r: Spot) => {
  const k = s.teams[1 - r.team][0];
  return r.type === 'penalty' && (Math.abs(k.y - ownGoalY(s, 1 - r.team)) > LINE_WIDTH || Math.abs(k.x - W / 2) > GOAL_HALF);
};

/** The taker has not walked to the ball yet, or somebody is not where the Laws want him. */
const notReady = (s: State, r: Spot) => dist2(s.teams[r.team][r.idx], r.x, r.y) > M * M || keeperOffLine(s, r)
  || s.teams.some((team, t) => team.some((p, i) => !p.off && held(r, t, i) && !isLegal(s, r, p.x, p.y)));

/** A walking target of team t made legal while the other side's restart waits. */
const allowed = (s: State, t: number, x: number, y: number): [number, number] =>
  restartWaits(s) && s.set!.team !== t ? legalSpot(s, s.set!, x, y, LEGAL_PAD) : [x, y];

/** Something pushes the man by (nx, ny): he loses the part of his velocity that goes against it. */
function block(p: Player, nx: number, ny: number) {
  const dot = p.ax * nx + p.ay * ny, n2 = nx * nx + ny * ny;
  if (dot < 0) { p.ax -= div(dot * nx, n2); p.ay -= div(dot * ny, n2); }
}

/** Players inside the forbidden zone are put on its edge, a penalty keeper back on his line. */
function keepDistance(s: State, r: Spot) {
  s.teams.forEach((team, t) => team.forEach((p, i) => {
    if (p.off || !held(r, t, i)) return;
    const [x, y] = legalSpot(s, r, p.x, p.y);
    block(p, x - p.x, y - p.y);
    p.x = x; p.y = y;
  }));
  if (keeperOffLine(s, r)) Object.assign(s.teams[1 - r.team][0], { x: W / 2, y: ownGoalY(s, 1 - r.team) });
}

/** How far y is from team t's own goal line. */
const depthOf = (s: State, t: number, y: number) => Math.abs(y - ownGoalY(s, t));

/** Where team t's defenders hold their line: up when the ball is far, dropping goal-side as it comes. */
const lineDepth = (s: State, t: number) => clamp(div(depthOf(s, t, s.ball.y) * LINE_STEP, 100) + M, LINE_MIN, LINE_MAX);

/** Man i's spot in his team's shape, for where the ball is and who has it. */
function home(s: State, t: number, i: number): [number, number] {
  const shape = s.tactics[t][s.tactic[t]], [fx, fd] = shape[i];
  const b = s.ball, a = atk(s, t), goalY = ownGoalY(s, t);
  let x = a === -1 ? fx : 1000 - fx;
  if (s.phase === 'kickoff') return [div(clamp(x, 40, 960) * W, 1000), goalY + a * div(clamp(Math.min(div(fd * 55, 100), 400), 30, 950) * H, 1000)];
  const ours = s.ownerTeam === t, role = lineOf(shape[i], i), wide = fx < 250 || fx > 750;
  const ballD = div(depthOf(s, t, b.y) * 1000, H), bx = div(b.x * 1000, W);
  if (!(ours && wide)) x += div((bx - 500) * 30, 100); // with the ball the wide men keep the width
  let depth = div(clamp(fd + div((ballD - 500) * 45, 100) + (ours ? 80 : -40), 30, 950) * H, 1000);
  if (role === 1) {
    // The slot's own depth still counts, a third of it: a libero stays behind the line, full-backs a touch ahead.
    depth = Math.max(LINE_MIN, lineDepth(s, t) + div((fd - 200) * H, 3000));
    if (ours && wide && ballD > 450 && (x < 500) === (bx < 500)) depth += 10 * M; // the full-back on the ball's side overlaps
  } else if (role) depth = Math.max(depth, lineDepth(s, t) + MID_GAP);
  return [div(clamp(x, 40, 960) * W, 1000), goalY + a * depth];
}

/** Positions gathered for openSpot: it runs often and measures the same men against every spot. */
const OPP_X = new Int32Array(11), OPP_Y = new Int32Array(11), MATE_X = new Int32Array(11), MATE_Y = new Int32Array(11);
let opps = 0, mateCount = 0;

/** How near (x, y) the gathered opponents come, squared, no more than `cap`². */
function room(x: number, y: number, cap: number): number {
  let best = cap * cap;
  for (let n = 0; n < opps; n++) {
    const d = (OPP_X[n] - x) ** 2 + (OPP_Y[n] - y) ** 2;
    if (d < best) best = d;
  }
  return isqrt(best);
}

/** How far the nearest gathered opponent stands off the straight pass from the ball to (x, y), no more than `cap`. */
function lane(b: Ball, x: number, y: number, cap: number): number {
  const dx = x - b.x, dy = y - b.y, len2 = dx * dx + dy * dy || 1;
  let best = cap * cap;
  for (let n = 0; n < opps; n++) {
    const k = Math.min(div(((OPP_X[n] - b.x) * dx + (OPP_Y[n] - b.y) * dy) * 1000, len2), 1000);
    if (k <= 0) continue; // a man behind the passer is not in its way
    const d = (OPP_X[n] - b.x - div(dx * k, 1000)) ** 2 + (OPP_Y[n] - b.y - div(dy * k, 1000)) ** 2;
    if (d < best) best = d;
  }
  return isqrt(best);
}

/**
 * The formation spot (x, y) moved into room: away from opponents and team-mates, where a pass can reach him,
 * not too far from the ball. He looks again only now and then, and stays unless somewhere is better.
 */
function openSpot(s: State, t: number, i: number, x: number, y: number): [number, number] {
  const spots = (s.support ??= Array<number>(22).fill(0)), at = t * 11 + i, up = -atk(s, t); // SPOTS are drawn for a side attacking y = 0
  if ((s.frame + i * 5) % SUPPORT_EVERY === 0) {
    opps = mateCount = 0;
    for (const o of s.teams[1 - t]) if (!o.off) { OPP_X[opps] = o.x; OPP_Y[opps] = o.y; opps++; }
    for (let j = 0; j < 11; j++) {
      const q = s.teams[t][j];
      if (j !== i && !q.off) { MATE_X[mateCount] = q.x; MATE_Y[mateCount] = q.y; mateCount++; }
    }
    let best = -Infinity, pick = spots[at];
    for (let k = 0; k < SPOTS.length; k++) {
      const X = clamp(x + SPOTS[k][0], 2 * M, W - 2 * M), Y = clamp(y + up * SPOTS[k][1], 2 * M, H - 2 * M);
      const far = isqrt(dist2(s.ball, X, Y));
      let mates = 8 * M;
      for (let n = 0; n < mateCount; n++) mates = Math.min(mates, Math.abs(MATE_X[n] - X) + Math.abs(MATE_Y[n] - Y));
      let score = div(mates, 2) - div(Math.max(0, far - 22 * M) + Math.max(0, 8 * M - far), 2) + (k === spots[at] ? M : 0);
      if (score + 13 * M <= best) continue; // the most room and lane can add
      score += room(X, Y, 7 * M);
      if (score + 6 * M <= best) continue;
      score += 2 * lane(s.ball, X, Y, 3 * M);
      if (score > best) { best = score; pick = k; }
    }
    spots[at] = pick;
  }
  return [clamp(x + SPOTS[spots[at]][0], 2 * M, W - 2 * M), clamp(y + up * SPOTS[spots[at]][1], 2 * M, H - 2 * M)];
}

/**
 * Team t's defenders and midfielders pick up the attackers near its goal, one each, the nearest to the goal
 * first. `busy` are the slots that press, cover or are steered. The man with the ball is the pressers' job.
 */
function mark(s: State, t: number, busy: number) {
  const marks = (s.marks ??= [Array<number>(11).fill(-1), Array<number>(11).fill(-1)])[t];
  const men = s.teams[t], opp = s.teams[1 - t], shape = s.tactics[t][s.tactic[t]];
  let free = 0, open = 0;
  for (let i = 1; i < 11; i++) {
    const p = men[i], q = opp[i], role = lineOf(shape[i], i);
    if (!p.off && !p.down && !p.slide && !(busy & (1 << i)) && role < 3) free |= 1 << i;
    if (!q.off && depthOf(s, t, q.y) < MARK_DEPTH && !(s.ownerTeam !== t && s.ownerIdx === i)) open |= 1 << i;
  }
  const was = marks.slice();
  marks.fill(-1);
  while (open && free) {
    let j = -1, depth = Infinity;
    for (let k = 1; k < 11; k++) if (open & (1 << k) && depthOf(s, t, opp[k].y) < depth) { j = k; depth = depthOf(s, t, opp[k].y); }
    let i = -1, bd = Infinity;
    for (let k = 1; k < 11; k++) {
      if (!(free & (1 << k))) continue;
      const d = isqrt(dist2(men[k], opp[j].x, opp[j].y)) - (was[k] === j ? MARK_KEEP : 0);
      if (d < bd) { bd = d; i = k; }
    }
    marks[i] = j; open &= ~(1 << j); free &= ~(1 << i);
  }
}

/** The spot goal-side of the man marked: on the line from him to the middle of the goal. */
function goalSide(s: State, t: number, q: Player): [number, number] {
  const x = q.x + q.ax * 10, y = q.y + q.ay * 10, gy = ownGoalY(s, t), dx = W / 2 - x, dy = gy - y;
  const d = isqrt(dx * dx + dy * dy) || 1, off = Math.min(inBox(x, y, gy, 0) ? MARK_TIGHT : MARK_LOOSE, d);
  return [x + div(dx * off, d), y + div(dy * off, d)];
}

/**
 * y of team t's offside line (Law 11): a man beyond it, nearer to the goal he attacks, is in an offside
 * position; level is onside. It is the second-last opponent, the ball or halfway, whichever is furthest up.
 */
export function offsideLine(s: State, t: number): number {
  const a = atk(s, t);
  let last = -(1 << 30), second = last; // small integers, no filter and sort: this runs for every man on every tick
  for (const p of s.teams[1 - t]) {
    if (p.off) continue;
    const d = p.y * a;
    if (d > last) { second = last; last = d; } else if (d > second) second = d;
  }
  return a * Math.max(second, s.ball.y * a, (H / 2) * a);
}

/** There is no offside at a penalty, nor straight from a throw-in, a corner or a goal kick. */
const noOffside = (s: State) => (!!s.pk && !s.pk.kicked) || (restartWaits(s) && ['throw', 'corner', 'goalkick'].includes(s.set!.type));

/** The `offside` bits of team t as things stand. */
export function offsideMen(s: State, t: number, line = offsideLine(s, t)): number {
  if (noOffside(s)) return 0;
  const men = s.teams[t], a = atk(s, t);
  let bits = 0;
  for (let i = 0; i < men.length; i++) if (!men[i].off && (men[i].y - line) * a > 0) bits |= 1 << i;
  return bits;
}

/** The men of team t who may not play the ball now. */
const flagged = (s: State, t: number) => (s.offsideTeam === t ? s.offside ?? 0 : 0);

/** `lastTouch` has played the ball: his team-mates are judged as they stand now. */
function judge(s: State) {
  s.offsideTeam = s.lastTouch;
  s.judgedLine = offsideLine(s, s.lastTouch);
  s.offside = offsideMen(s, s.lastTouch, s.judgedLine) & ~(1 << s.lastIdx);
  s.passTo = -1;
}

/** Offside and not the man the pass was aimed at. */
const uninvited = (s: State, t: number, i: number) => i !== s.passTo && !!(flagged(s, t) & (1 << i));

/**
 * The loose ball team t played last is on its way into the goal t attacks.
 * ponytail: straight line over 1.5 s, no height, bounce or frame; follow freeBall() if that misjudges.
 */
function goalBound(s: State, t: number): boolean {
  const b = s.ball, a = atk(s, t), v = b.vy * a, speed = isqrt(b.vx * b.vx + b.vy * b.vy);
  const d = (ownGoalY(s, 1 - t) - b.y) * a + OUT; // left to go until the whole ball is over the line
  return s.ownerTeam < 0 && s.lastTouch === t && s.set?.type !== 'throw' && !s.set?.indirect && v > 0
    && div(d * speed, v) <= (b.z > 0 ? speed * GOAL_BOUND : rollDist(s, speed, GOAL_BOUND))
    && Math.abs(b.x + div(b.vx * d, v) - W / 2) < GOAL_HALF;
}

/** An uninvited man off the stick lets a shot go, and a ball an onside team-mate is near enough to take. */
function leaves(s: State, t: number, i: number): boolean {
  const off = flagged(s, t), b = s.ball;
  return uninvited(s, t, i) && i !== s.controlled[t]
    && (goalBound(s, t) || s.teams[t].some((q, j) => j > 0 && !(off & (1 << j)) && !q.off && !q.down && dist2(q, b.x, b.y) < LEAVE * LEAVE));
}

/** Man i of team t goes for a loose ball: if he is flagged, the whistle goes instead (Law 11: indirect free kick). */
function offence(s: State, t: number, i: number): boolean {
  if (!(flagged(s, t) & (1 << i))) return false;
  s.offsideCall = { team: t, y: s.judgedLine ?? offsideLine(s, t) };
  (s.stats.offsides ??= [0, 0])[t]++; // ??=: states saved before offsides were counted
  out(s, 1 - t, 'free', clamp(s.ball.x, M, W - M), clamp(s.ball.y, M, H - M), 'offside');
  if (s.restart) s.restart.indirect = true;
  return true;
}

/** How much a man heading for speed `top` may change his velocity in a tick: less with less grip (ice: long slides). */
const accel = (s: State, top: number) => Math.ceil((top * (50 + PITCHES[s.pitch].grip)) / (150 * ACCEL_TICKS));
const braking = (s: State, top: number) => div(accel(s, top) * 3, 2);

function steer(s: State, p: Player, tx: number, ty: number, max: number) {
  const dx = tx - p.x, dy = ty - p.y, d = isqrt(dx * dx + dy * dy);
  if (d < 160) { p.vx = p.vy = 0; return; }
  // Slow enough to stop there, not to circle it; a dive (faster than he runs) goes flat out.
  const v = Math.min(max, div(d, 5), max > runSpeed(s, p) ? max : isqrt(d * braking(s, max)));
  p.vx = div(dx * v, d); p.vy = div(dy * v, d);
  p.fx = div(dx * 1000, d); p.fy = div(dy * 1000, d);
}

function startPeriod(s: State, period: number) {
  s.period = period;
  if (period === 2) for (const t of [0, 1]) { s.subsLeft[t]++; s.subWindows[t]++; } // extra time: one more of each
  s.sides = period % 2 === 0 ? [-1, 1] : [1, -1];
  kickoff(s, period % 2 === 0 ? s.firstKickoff : 1 - s.firstKickoff);
}

function placeBall(s: State, x: number, y: number) {
  Object.assign(s.ball, { x, y, z: 0, vx: 0, vy: 0, vz: 0, ...NO_REST });
  s.ownerTeam = s.ownerIdx = -1;
  s.after = null;
  s.set = null;
  s.penaltyKick = s.shot = null;
  s.offside = 0;
  s.adv = null;
}

/** The whistle: the ball lies on the spot and the taker stands at it until he kicks. */
function startRestart(s: State, type: RestartType | 'kickoff', team: number, idx: number, x: number, y: number) {
  s.phase = 'play';
  give(s, team, idx);
  s.set = { type, team, idx, x, y, wait: 0, taken: 0 };
  standAtBall(s);
}

/**
 * The taker turns round the still ball, behind it as he faces (outside the line at a corner).
 * At a throw-in he stands on the line and holds it above his head (Law 15).
 */
function standAtBall(s: State) {
  const r = s.set!, p = s.teams[r.team][r.idx];
  const hands = r.type === 'throw', back = hands ? 0 : 360;
  Object.assign(p, { x: r.x - div(p.fx * back, 1000), y: r.y - div(p.fy * back, 1000), vx: 0, vy: 0, ax: 0, ay: 0 });
  Object.assign(s.ball, { x: r.x, y: r.y, z: hands ? HAND_Z : 0, vx: 0, vy: 0, vz: 0, ...NO_REST });
}

/** One axis of a velocity or direction from a spot at `at`: on the line 0 or `max`, at least `min` into the pitch. */
const offLine = (v: number, at: number, max: number, min: number) => (at === 0 ? Math.max(v, min) : at === max ? Math.min(v, 0 - min) : v);

/** A throw-in or corner aim turned into the pitch (×1000); from any other spot only the length changes. */
function aimIn(r: { x: number; y: number }, dx: number, dy: number): [number, number] {
  const min = div(isqrt(dx * dx + dy * dy) * LINE_AIM, 1000), x = offLine(dx, r.x, W, min), y = offLine(dy, r.y, H, min);
  const d = isqrt(x * x + y * y) || 1;
  return [div(x * 1000, d), div(y * 1000, d)];
}

/** A penalty aim turned forward (Law 14). */
const aimAhead = (s: State, t: number, dx: number, dy: number) => aimIn({ x: W / 2, y: ownGoalY(s, t) }, dx, dy);

/**
 * Direction of a restart pass: to the free team-mate (no opponent within 4 m) closest to (x, y),
 * failing that any team-mate in passing range, failing that towards the middle of the pitch.
 */
export function restartAim(s: State, t: number, p: Player, x: number, y: number): [number, number] {
  let best: Player | null = null, bd = Infinity, free = false;
  const off = offsideMen(s, t);
  for (const [i, q] of s.teams[t].entries()) {
    const d = dist2(q, p.x, p.y);
    if (q === p || q.off || off & (1 << i) || d < 4 * M * 4 * M || d > 40 * M * 40 * M) continue;
    const open = !s.teams[1 - t].some((o) => !o.off && dist2(o, q.x, q.y) < 4 * M * 4 * M), far = dist2(q, x, y);
    if ((open && !free) || (open === free && far < bd)) { best = q; bd = far; free = open; }
  }
  return best ? [best.x - p.x, best.y - p.y] : [W / 2 - p.x, H / 2 - p.y || atk(s, t) * M];
}

/** Nobody kicked in time: the taker passes by himself (a keeper releases on his own, a penalty is shot). */
function awaitKick(s: State) {
  const r = s.set!;
  const limit = RESTART_WAIT + Math.min(s.hold[r.team], TICK_HZ); // up to 1 s more to finish a kick being charged
  if (s.ownerTeam >= 0 && ++r.wait > limit && r.idx && r.type !== 'penalty') {
    const p = s.teams[r.team][r.idx], [dx, dy] = restartAim(s, r.team, p, p.x, p.y), d = isqrt(dx * dx + dy * dy) || 1;
    p.fx = div(dx * 1000, d); p.fy = div(dy * 1000, d);
    kick(s, r.team, p, 0);
  }
  if (s.ownerTeam < 0) r.taken = 1;
}

function kickoff(s: State, team: number) {
  s.phase = 'kickoff'; s.timer = 70; s.kickoffTeam = team; s.restart = null; s.pk = null;
  placeBall(s, W / 2, H / 2);
  s.hold = [0, 0]; s.keeperHold = 0;
  for (let t = 0; t < 2; t++) {
    s.teams[t].forEach((p, i) => {
      if (p.off) return;
      const [x, y] = home(s, t, i);
      Object.assign(p, { x, y, vx: 0, vy: 0, ax: 0, ay: 0, fx: 0, fy: atk(s, t) * 1000, slide: 0, down: 0, cool: 0 });
    });
  }
  const f = s.teams[team][STRIKER].off ? s.teams[team].find((p, i) => i > 0 && !p.off)! : s.teams[team][STRIKER];
  f.x = W / 2 - 300; f.y = H / 2 - atk(s, team) * 600;
  // He faces a team-mate, so PASS without the stick does not give the ball to the opponents.
  const [dx, dy] = restartAim(s, team, f, f.x, f.y), d = isqrt(dx * dx + dy * dy) || 1;
  f.fx = div(dx * 1000, d); f.fy = div(dy * 1000, d);
  s.controlled = [STRIKER, STRIKER].map((c, t) => (s.teams[t][c].off ? s.teams[t].findIndex((p, i) => i > 0 && !p.off) : c));
}

function give(s: State, t: number, i: number) {
  s.ownerTeam = t; s.ownerIdx = i; s.lastTouch = t; s.lastIdx = i;
  s.after = null;
  s.stride = 0;
  s.touched = undefined;
  s.noHands = false;
  if (i > 0) s.controlled[t] = i;
  else s.keeperHold = 0;
  dribble(s);
}

/** A man's velocity goes towards the wanted one with weight; a slide, a keeper's dive and a fall are as sudden as before. */
function movePlayers(s: State) {
  for (const team of s.teams) {
    for (const p of team) {
      if (p.off) continue;
      const dx = p.vx - p.ax, dy = p.vy - p.ay;
      if (dx || dy) {
        const d = isqrt(dx * dx + dy * dy), run = runSpeed(s, p);
        const lunge = Math.max(p.vx * p.vx + p.vy * p.vy, p.ax * p.ax + p.ay * p.ay) > run * run;
        const limit = dx * p.ax + dy * p.ay < 0 ? braking(s, run) : accel(s, run);
        if (p.slide || p.down || lunge || d <= limit) { p.ax = p.vx; p.ay = p.vy; }
        else { p.ax += div(dx * limit, d); p.ay += div(dy * limit, d); }
      }
      p.x = clamp(p.x + p.ax, -3 * M, W + 3 * M);
      p.y = clamp(p.y + p.ay, -3 * M, H + 3 * M);
    }
  }
  separate(s);
}

const MEN: Player[] = [], XS: number[] = [], YS: number[] = [], PUSH_X = new Int32Array(22), PUSH_Y = new Int32Array(22);

/**
 * Men on their feet do not run through each other. All pushes are worked out from where everybody is, then
 * made at once, so neither team goes first. Of a pair, whoever runs into the other gives way (a man shielding
 * the ball is not bulldozed), and each steps to his own right to get round. Sliding and lying men are no obstacle.
 */
function separate(s: State) {
  // Positions in plain arrays, kept from tick to tick: the pair loop runs 231 times a tick.
  const men = MEN, xs = XS, ys = YS;
  let count = 0;
  for (const team of s.teams) for (const p of team) if (!p.off && !p.slide && !p.down) { men[count] = p; xs[count] = p.x; ys[count] = p.y; count++; }
  let pushed = false;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      let dx = xs[i] - xs[j];
      if (dx >= BODY || dx <= -BODY) continue;
      const dy = ys[i] - ys[j];
      if (dy >= BODY || dy <= -BODY || dx * dx + dy * dy >= BODY * BODY) continue;
      const a = men[i], b = men[j];
      if (!dx && !dy) dx = 1;
      const d = isqrt(dx * dx + dy * dy), gap = BODY - d;
      const wa = Math.max(0, -(a.ax * dx + a.ay * dy)), wb = Math.max(0, b.ax * dx + b.ay * dy);
      if (!pushed) { pushed = true; PUSH_X.fill(0); PUSH_Y.fill(0); }
      for (let n = 0; n < 2; n++) {
        const k = n ? j : i, sign = n ? -1 : 1, w = n ? wb : wa;
        const out = wa + wb ? Math.ceil((gap * w) / (wa + wb)) : (gap + 1) >> 1, side = wa + wb ? out >> 1 : 0;
        PUSH_X[k] += sign * div(dx * out - dy * side, d);
        PUSH_Y[k] += sign * div(dy * out + dx * side, d);
      }
    }
  }
  if (!pushed) return;
  for (let i = 0; i < count; i++) {
    const px = PUSH_X[i], py = PUSH_Y[i], p = men[i];
    if (!px && !py) continue;
    // His step this tick with the push in it.
    const sx = p.ax + px, sy = p.ay + py, n = isqrt(sx * sx + sy * sy), most = Math.max(isqrt(p.ax * p.ax + p.ay * p.ay), SHOVE);
    const x = (n > most ? div(sx * most, n) : sx) - p.ax, y = (n > most ? div(sy * most, n) : sy) - p.ay;
    // Nobody is shoved off the pitch.
    p.x = clamp(p.x + x, Math.min(p.x, 0), Math.max(p.x, W));
    p.y = clamp(p.y + y, Math.min(p.y, 0), Math.max(p.y, H));
  }
}

function deadBall(s: State) {
  s.hold = [0, 0];
  const r = s.restart, late = --s.timer <= 0;
  // The restart waits a little longer for the taker and for opponents who are still too close.
  if (!late || (r && s.timer > -LEGAL_WAIT && notReady(s, r))) {
    // After the ball crosses a line it keeps rolling for OUT_ROLL frames before it is placed for the restart.
    if (s.phase === 'out' && s.timer > 60) freeBall(s);
    if (s.phase === 'out' && s.timer === 60) placeBall(s, s.restart!.x, s.restart!.y);
    if (s.phase === 'goal') freeBall(s);
    if (s.phase === 'shootout' || s.phase === 'kickoff') return;
    for (let t = 0; t < 2; t++) {
      s.teams[t].forEach((p, i) => {
        if (p.off) return;
        if (r && r.team === t && r.idx === i) return steer(s, p, r.x, r.y, runSpeed(s, p));
        let [x, y] = home(s, t, i);
        if (r && r.type === 'penalty' && i === 0 && t !== r.team) [x, y] = [W / 2, ownGoalY(s, t)];
        // Once the pause is over a player too close takes the shortest way out.
        if (r && held(r, t, i)) [x, y] = legalSpot(s, r, late ? p.x : x, late ? p.y : y, LEGAL_PAD);
        steer(s, p, x, y, runSpeed(s, p));
      });
    }
    movePlayers(s);
    return;
  }
  if (r) keepDistance(s, r); // the cap ran out
  switch (s.phase) {
    case 'kickoff':
      startRestart(s, 'kickoff', s.kickoffTeam, s.controlled[s.kickoffTeam], W / 2, H / 2);
      break;
    case 'out': {
      const r = s.restart!;
      const p = s.teams[r.team][r.idx];
      const gx = W / 2, gy = r.type === 'penalty' ? ownGoalY(s, 1 - r.team) : H / 2;
      const dx = gx - r.x, dy = gy - r.y || (dx ? 0 : atk(s, r.team) * M), d = isqrt(dx * dx + dy * dy); // on the centre spot: forward
      Object.assign(p, { down: 0, fx: div(dx * 1000, d), fy: div(dy * 1000, d) }); // a fouled player takes it on his feet
      if (r.type === 'penalty') {
        s.pk = { team: r.team, idx: r.idx, kicked: 0, t: 0, dive: 0, wait: 0 };
        Object.assign(s.teams[1 - r.team][0], { fx: 0, fy: atk(s, 1 - r.team) * 1000, vx: 0, vy: 0, ax: 0, ay: 0 });
      }
      s.restart = null;
      startRestart(s, r.type, r.team, r.idx, r.x, r.y);
      if (r.indirect) s.set!.indirect = true;
      break;
    }
    case 'goal':
      if (s.period === 4) nextPenalty(s);
      else if (s.tick >= periodEnd(s)) endPeriod(s); // a penalty scored after time was up
      else kickoff(s, s.kickoffTeam);
      break;
    case 'half':
      if (s.period < 3) startPeriod(s, s.period + 1);
      else startShootout(s);
      break;
    case 'shootout':
      s.phase = 'play';
      break;
  }
}

function pickControlled(s: State, t: number) {
  if (restartWaits(s) && s.set!.team === t && s.set!.idx) {
    s.controlled[t] = s.set!.idx;
    return;
  }
  if (s.pk) {
    s.controlled[t] = s.pk.team === t ? s.pk.idx : s.controlled[t];
    return;
  }
  if (s.ownerTeam === t) {
    if (s.ownerIdx > 0) s.controlled[t] = s.ownerIdx;
    return;
  }
  const cur = s.teams[t][s.controlled[t]];
  if (cur.slide > 0 && !cur.off) return;
  const b = s.ball, px = b.x + b.vx * 8, py = b.y + b.vy * 8;
  const out = cur.off || barred(s, t, s.controlled[t]) || uninvited(s, t, s.controlled[t]);
  let best = s.controlled[t], bd = out ? Infinity : dist2(cur, px, py);
  for (let i = 1; i < 11; i++) {
    const p = s.teams[t][i], d = dist2(p, px, py);
    if (active(p) && !p.down && !barred(s, t, i) && !uninvited(s, t, i) && d < bd) { bd = d; best = i; }
  }
  if (out || cur.down || isqrt(bd) + 3 * M < isqrt(dist2(cur, px, py))) s.controlled[t] = best;
}

function nearestOutfield(s: State, t: number, x: number, y: number, skip: number, avoid = 0): number {
  let best = -1, bd = Infinity;
  for (let i = 1; i < 11; i++) {
    const p = s.teams[t][i], d = dist2(p, x, y);
    if (i !== skip && !(avoid & (1 << i)) && active(p) && !barred(s, t, i) && d < bd) { bd = d; best = i; }
  }
  return best;
}

function live(s: State, inputs: readonly number[]) {
  const b = s.ball;
  pickControlled(s, 0);
  pickControlled(s, 1);
  for (let t = 0; t < 2; t++) {
    // Without the ball a second man helps: he covers goal-side while the first presses, and goes in when that one is beaten.
    let hx = b.x, hy = b.y, helper = -1;
    if (s.ownerTeam !== t && !s.pk && !restartWaits(s)) {
      const first = s.teams[t][s.controlled[t]];
      if (s.ownerTeam >= 0 && dist2(first, b.x, b.y) < PRESS_NEAR * PRESS_NEAR && depthOf(s, t, first.y) < depthOf(s, t, b.y) + M) {
        const dx = W / 2 - b.x, dy = ownGoalY(s, t) - b.y, d = isqrt(dx * dx + dy * dy) || 1, gap = Math.min(COVER_GAP, d >> 1);
        hx += div(dx * gap, d); hy += div(dy * gap, d);
      }
      helper = nearestOutfield(s, t, hx, hy, s.controlled[t], flagged(s, t));
    }
    const ours = s.ownerTeam === t || (s.ownerTeam < 0 && s.lastTouch === t);
    if (!ours && !s.pk) mark(s, t, (1 << s.controlled[t]) | (helper < 0 ? 0 : 1 << helper));
    // With the ball theirs or loose, men the stick does not steer stay onside.
    const line = s.ownerTeam === 1 - t || noOffside(s) ? null : offsideLine(s, t), a = atk(s, t);
    s.teams[t].forEach((p, i) => {
      if (p.off) return;
      if (p.cool > 0) p.cool--;
      // During a penalty only the taker and the defending keeper move (in a shootout, until it is resolved).
      const pkActor = s.pk && ((t === s.pk.team && i === s.pk.idx) || (i === 0 && t !== s.pk.team));
      // After a team-mate's kick only the men who were offside at it still hold back: the others run on.
      const holds = line !== null && (s.ownerTeam === t || s.lastTouch !== t || !!(flagged(s, t) & (1 << i)));
      // At a kick-off everybody but the taker stands, in his own half.
      const atKickoff = restartWaits(s) && s.set!.type === 'kickoff' && !(t === s.set!.team && i === s.set!.idx);
      const frozen = atKickoff || (s.pk && !pkActor && (!s.pk.kicked || s.period === 4));
      if (p.slide > 0) {
        if (--p.slide === 0) { p.down = 24; p.fell = 0; p.vx = p.vy = 0; }
      } else if (p.down > 0) {
        p.down--; p.vx = p.vy = 0;
      } else if (frozen) {
        p.vx = p.vy = 0;
      } else if (i === 0 && !takes(s, t, i)) keeper(s, t);
      else if (i === s.controlled[t]) control(s, t, p, inputs[t] | 0);
      else if (i === helper) steer(s, p, hx, hy, div(runSpeed(s, p) * 9, 10));
      else {
        let [x, y] = home(s, t, i), pace = 85;
        const marked = ours || s.pk ? -1 : s.marks![t][i], role = lineOf(s.tactics[t][s.tactic[t]][i], i);
        if (marked >= 0) { [x, y] = goalSide(s, t, s.teams[1 - t][marked]); pace = 100; }
        else if (ours && role && !restartWaits(s)) {
          [x, y] = openSpot(s, t, i, x, y);
          if (role > 1) pace = 100;
          if (role === 3 && line !== null) {
            // A forward waits on the shoulder of the last defender while the ball is held; once it is played he runs on.
            const shoulder = line - a * FORWARD_MARGIN;
            if ((shoulder - b.y) * a < 30 * M && depthOf(s, t, b.y) > 35 * M && (s.ownerTeam === t || (shoulder - y) * a > 0)) y = shoulder;
            y = clamp(y, 8 * M, H - 8 * M);
          }
        }
        if (restartWaits(s)) [x, y] = allowed(s, t, x, y);
        if (holds) {
          // A forward stays further back: a defence stepping up must not leave him offside.
          const margin = role === 3 ? FORWARD_MARGIN : ONSIDE_MARGIN;
          if ((y - line) * a > -margin) y = line - a * margin;
          if ((p.y - line) * a > 0) pace = 100; // caught offside: hurry back
        }
        steer(s, p, x, y, div(runSpeed(s, p) * pace, 100));
      }
    });
  }
  if (restartWaits(s)) awaitKick(s);
  movePlayers(s);
  if (restartWaits(s)) { keepDistance(s, s.set!); standAtBall(s); }
  else if (s.ownerTeam >= 0) dribble(s);
  else { aftertouch(s, inputs); freeBall(s); }
  contest(s);
  // Kept up while the ball is held, so after a kick it tells how they stood when it was struck.
  if (s.ownerTeam >= 0) judge(s);
  if (s.set?.taken && (s.lastTouch !== s.set.team || s.lastIdx !== s.set.idx)) s.set = null; // touched by another player
  if (s.ownerTeam >= 0 && !restartWaits(s)) s.stats.poss[s.ownerTeam]++;
  if (s.pk && s.pk.kicked) s.pk.t++;
  else if (s.pk && s.phase === 'play' && ++s.pk.wait > 600 && s.ownerTeam === s.pk.team) kick(s, s.pk.team, s.teams[s.pk.team][s.pk.idx], 20); // nobody shoots in 10 s (a player left the phone): he shoots himself
  rules(s);
  const adv = s.adv;
  if (adv && (s.phase === 'out' || (s.phase === 'play' && !goalBound(s, 1 - adv.t)))) foul(s, adv.t, s.teams[adv.t][adv.i], s.teams[1 - adv.t][adv.v]);
  if (s.phase !== 'play' || s.period === 4 || restartWaits(s)) return;
  if (s.penaltyKick && penaltyOver(s, s.penaltyKick)) s.penaltyKick = null;
  const end = periodEnd(s);
  if (s.tick < end) s.tick++;
  if (s.tick >= end && !s.penaltyKick) endPeriod(s); // Law 7: a penalty is completed first
}

/** Match clock at which the current period ends. */
function periodEnd(s: State): number {
  const r = s.regTicks;
  return [r >> 1, r, r + div(r, 6), r + div(r, 3)][s.period];
}

/** A kicked penalty is over once another player plays it, it is held or stops, or the keeper turns it away. */
function penaltyOver(s: State, k: { team: number; idx: number }): boolean {
  const b = s.ball, keeperTouch = s.lastTouch !== k.team && s.lastIdx === 0;
  if (!keeperTouch && !(s.lastTouch === k.team && s.lastIdx === k.idx)) return true;
  return s.ownerTeam >= 0 || (!b.vx && !b.vy && !b.vz) || (keeperTouch && b.vy * atk(s, 1 - k.team) > 0);
}

/** Level after this match, counting a two-legged tie's aggregate and away goals. */
export function level(s: State): boolean {
  const agg = s.tie?.agg ?? [0, 0], a = s.score[0] + agg[0], b = s.score[1] + agg[1];
  if (a !== b) return false;
  // Team 1 is away in this leg, team 0 was away in the first leg (its first-leg goals are agg[0]).
  return !s.tie?.awayGoals || agg[0] === s.score[1];
}

function endPeriod(s: State) {
  const tied = level(s);
  placeBall(s, W / 2, H / 2);
  s.restart = null;
  if (s.period === 0 || s.period === 2) { s.phase = 'half'; s.timer = 180; say(s, 'half'); return; }
  if (s.period === 1 && tied && s.extraTime) { s.phase = 'half'; s.timer = 180; say(s, 'et'); return; }
  if (tied && s.penalties) { s.period = 3; s.phase = 'half'; s.timer = 180; say(s, 'shootout'); return; }
  s.phase = 'end';
  say(s, 'end');
}

function startShootout(s: State) {
  s.period = 4;
  s.so = { goals: [0, 0], taken: [0, 0], turn: rnd(s, 2) };
  setupPenalty(s);
}

/**
 * Law 10: the order of team t's takers, best shooters first, round after round. The side with more men
 * leaves out its weakest ones, never the keeper.
 */
function kickers(s: State, t: number): number[] {
  const men = s.teams[t], equal = s.teams[1 - t].filter(active).length;
  const order = men.map((_, i) => i).filter((i) => active(men[i])).sort((a, b) => men[b].sh - men[a].sh || a - b);
  for (let k = order.length - 1; order.length > equal; k--) if (order[k]) order.splice(k, 1);
  return order;
}

/** Man i of team t is taking a penalty: a keeper who does (in a shoot-out) is no keeper meanwhile. */
const takes = (s: State, t: number, i: number) => s.pk?.team === t && s.pk.idx === i;

function setupPenalty(s: State) {
  const so = s.so!, t = so.turn;
  s.sides = t === 0 ? [-1, 1] : [1, -1]; // shooter always attacks the goal at y = 0
  const order = kickers(s, t), idx = order[so.taken[t] % order.length];
  for (let tt = 0; tt < 2; tt++) {
    s.teams[tt].forEach((p, i) => {
      if (p.off) return;
      Object.assign(p, { x: W / 2 - 6 * M + i * M + tt * 400, y: H / 2 - tt * 2 * M, vx: 0, vy: 0, ax: 0, ay: 0, fx: 0, fy: -1000, slide: 0, down: 0, cool: 0 });
    });
  }
  Object.assign(s.teams[1 - t][0], { x: W / 2, y: 0, fy: 1000 });
  const p = s.teams[t][idx];
  Object.assign(p, { x: W / 2, y: PEN_SPOT + 360 });
  placeBall(s, W / 2, PEN_SPOT);
  s.pk = { team: t, idx, kicked: 0, t: 0, dive: 0, wait: 0 };
  s.controlled[t] = idx;
  s.phase = 'shootout'; s.timer = 60;
  give(s, t, idx);
  s.set = { type: 'penalty', team: t, idx, x: W / 2, y: PEN_SPOT, wait: 0, taken: 0 };
  standAtBall(s); // the ball stays on the spot while he aims
}

function penaltyResult(s: State, scored: boolean) {
  const so = s.so!, t = so.turn;
  so.taken[t]++;
  if (scored) so.goals[t]++;
  s.phase = 'goal'; s.timer = 90; s.pk = null;
  say(s, scored ? 'goal' : 'miss');
}

function nextPenalty(s: State) {
  const so = s.so!, [g0, g1] = so.goals, [k0, k1] = so.taken;
  const left0 = Math.max(0, 5 - k0), left1 = Math.max(0, 5 - k1);
  const decided = k0 >= 5 && k1 >= 5 ? k0 === k1 && g0 !== g1 : g0 + left0 < g1 || g1 + left1 < g0;
  if (decided) { s.phase = 'end'; say(s, 'end'); return; }
  so.turn = 1 - so.turn;
  setupPenalty(s);
}

function control(s: State, t: number, p: Player, inp: number) {
  const prev = s.prevInput[t];
  const own = s.ownerTeam === t && s.ownerIdx === s.controlled[t];
  const [dx, dy] = dirVec(inp);
  const penalty = !!s.pk && !s.pk.kicked, taking = own && restartWaits(s);
  const locked = penalty || taking; // the taker only aims
  // His own first touch has put the ball a step away: the button is for that ball, not for a tackle.
  const b = s.ball, near = s.ownerTeam < 0 && s.frame - (s.touched ?? -TICK_HZ) < TICK_HZ && s.lastTouch === t && s.lastIdx === s.controlled[t];
  if ((dx || dy) && !locked) {
    const v = own ? dribbleSpeed(s, p) : runSpeed(s, p);
    p.fx = dx; p.fy = dy; p.vx = div(dx * v, 1000); p.vy = div(dy * v, 1000);
  } else {
    if (dx || dy) [p.fx, p.fy] = penalty ? aimAhead(s, t, dx, dy) : taking ? aimIn(s.set!, dx, dy) : [dx, dy];
    p.vx = p.vy = 0;
  }
  if (inp & KICK) {
    if (!locked || !(prev & KICK) || s.hold[t]) s.hold[t]++; // a button held since before the whistle does not kick
    if (!(prev & KICK) && !own && !(near && dist2(p, b.x, b.y) < 4 * M * M) && s.ownerTeam !== t && !s.pk && !restartWaits(s)) {
      p.slide = 18; p.played = false; p.vx = div(p.fx * 190, 1000); p.vy = div(p.fy * 190, 1000);
    }
  } else {
    if (prev & KICK && (own || (near && !p.slide && dist2(p, b.x, b.y) < M * M && b.z < 800)) && s.hold[t]) {
      kick(s, t, p, penalty ? Math.max(s.hold[t], PASS_MAX_HOLD) : s.hold[t]); // a penalty is always a shot
    }
    s.hold[t] = 0;
  }
}

export function passTarget(s: State, t: number, p: Player): Player | null {
  let best: Player | null = null, bestCos = 820, onside = false; // within ~35° of facing
  const off = offsideMen(s, t);
  for (const [i, q] of s.teams[t].entries()) {
    if (q === p || q.off) continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = isqrt(dx * dx + dy * dy);
    if (d < 4 * M || d > 40 * M) continue;
    const c = div(dx * p.fx + dy * p.fy, d);
    const on = !(off & (1 << i)); // an onside man in the cone goes before any offside one
    if (c > 820 && (on === onside ? c > bestCos : on)) { bestCos = c; best = q; onside = on; }
  }
  return best;
}

/** Aim point inside the goal p's team attacks, or null when not facing it in range. */
function goalAim(s: State, t: number, p: Player, from: { x: number; y: number }, skill: number): [number, number] | null {
  const gy = atk(s, t) === -1 ? 0 : H, tx = W / 2 - from.x, ty = gy - from.y, d = isqrt(tx * tx + ty * ty);
  // Within ~40° of the goal; from the penalty spot a diagonal (8-way stick) means the corner, ~60°.
  if (d > 38 * M || tx * p.fx + ty * p.fy <= (s.pk ? 500 : 770) * d) return null;
  const side = p.fx > 300 ? 1 : p.fx < -300 ? -1 : 0;
  // From the spot (11 m, no one in the way) the aim is tighter than in open play.
  const spread = div(GOAL_HALF * (s.pk ? 11 - skill : 16 - skill), 10);
  return [W / 2 + side * div(GOAL_HALF * (s.pk ? 6 : 7), 10) + rnd(s, spread + 1) - div(spread, 2), gy];
}

/**
 * Speed and lift of a throw meant to land `aim` away (null: nobody to aim at, into space).
 * Holding the button longer reaches further.
 */
function throwArc(aim: number | null, hold: number): [number, number] {
  const extra = div(clamp(hold - PASS_MAX_HOLD, 0, 31) * (THROW_MAX - THROW_REACH), 31);
  const d = Math.min(aim ?? THROW_SPACE + 2 * extra, THROW_REACH + extra);
  const vz = 30 + div(d * 45, THROW_REACH), v = 2 * vz + GRAVITY;
  const ticks = div(v + isqrt(v * v + 8 * GRAVITY * HAND_Z), 2 * GRAVITY); // in the air
  return [div(d * 1000, ticks * (1000 - ticks)), vz]; // 0.2% a tick of drag leaves (1000 - ticks) ‰ of the way
}

function kick(s: State, t: number, p: Player, hold: number) {
  const b = s.ball;
  let dx = p.fx, dy = p.fy, speed: number, vz = 0;
  const thrown = restartWaits(s) && s.set!.type === 'throw'; // by hand, never a shot
  if (thrown || hold < PASS_MAX_HOLD) {
    const q = passTarget(s, t, p);
    s.passTo = q ? s.teams[t].indexOf(q) : -1; // a pass to a man offside goes to him: the whistle follows
    if (q) {
      const e = (9 - p.pa) * 90;
      dx = q.x + q.ax * 20 - b.x + rnd(s, 2 * e + 1) - e; dy = q.y + q.ay * 20 - b.y + rnd(s, 2 * e + 1) - e;
      speed = Math.min(rollSpeed(s, isqrt(dx * dx + dy * dy), PASS_ARRIVE), PASS_TOP);
    } else speed = rollSpeed(s, 18 * M, 0);
    if (thrown) [speed, vz] = throwArc(q ? isqrt(dx * dx + dy * dy) : null, hold);
  } else {
    const h = Math.min(hold, 40);
    speed = 240 + (h - PASS_MAX_HOLD) * 7 + p.sh * 5;
    vz = Math.max(0, (h - 16) * 6);
    const aim = s.set?.indirect ? null : goalAim(s, t, p, b, p.sh); // no shot from an indirect free kick
    if (aim) { dx = aim[0] - b.x; dy = aim[1] - b.y; s.stats.shots[t]++; }
  }
  if (restartWaits(s)) [dx, dy] = aimIn(s.set!, dx, dy); // also after a pass has led its man or gone astray
  if (s.pk && !s.pk.kicked) [dx, dy] = aimAhead(s, t, dx, dy);
  const len = isqrt(dx * dx + dy * dy) || 1;
  b.vx = div(dx * speed, len); b.vy = div(dy * speed, len); b.vz = vz;
  s.ownerTeam = s.ownerIdx = -1; s.lastTouch = t; s.lastIdx = s.teams[t].indexOf(p); p.cool = 14;
  s.noHands = true;
  s.touched = undefined; // PASS or SHOT for that heavy touch is spent
  s.after = thrown ? null : { team: t, ticks: AFTERTOUCH_TICKS };
  if (s.pk) { s.pk.kicked = 1; s.pk.dive = rnd(s, 3) - 1; s.penaltyKick = { team: t, idx: s.lastIdx }; }
}

/**
 * Aftertouch: for a moment after a kick the kicker's stick bends the ball. Sideways
 * (relative to its flight) curves it, back lifts it, forward keeps it low. Speed is kept.
 */
function aftertouch(s: State, inputs: readonly number[]) {
  const a = s.after, b = s.ball;
  if (!a || a.ticks <= 0 || s.lastTouch !== a.team) { s.after = null; return; }
  a.ticks--;
  const [dx, dy] = dirVec(inputs[a.team] | 0);
  const speed = isqrt(b.vx * b.vx + b.vy * b.vy);
  if ((!dx && !dy) || speed < 60) return;
  const side = div(-dx * b.vy + dy * b.vx, speed); // stick across the flight (×1000); the ball bends towards the stick
  const along = div(dx * b.vx + dy * b.vy, speed); // input along the flight, ×1000
  if (Math.abs(side) > 300) {
    const k = div(side * CURVE, 1000); // ‰ of speed added sideways this tick
    const nvx = b.vx + div(-b.vy * k, 1000), nvy = b.vy + div(b.vx * k, 1000);
    const nl = isqrt(nvx * nvx + nvy * nvy) || 1;
    b.vx = div(nvx * speed, nl); b.vy = div(nvy * speed, nl);
    if (s.set) { b.vx = offLine(b.vx, s.set.x, W, 0); b.vy = offLine(b.vy, s.set.y, H, 0); } // nor bent back over that line
    if (s.pk) b.vy = offLine(b.vy, ownGoalY(s, a.team), H, div(speed * LINE_AIM, 1000)); // a penalty stays forward
  }
  if (along < -500 && b.vz >= -GRAVITY) b.vz += LIFT; // pull back: lift
  if (along > 500 && b.z > 0) b.vz -= LIFT; // push forward: dip
}

/**
 * The owner's ball: at his foot while he stands; on the run he pushes it ahead and catches it up, further the
 * faster he goes and the weaker his control. A keeper keeps it close.
 */
function dribble(s: State) {
  const p = s.teams[s.ownerTeam][s.ownerIdx], b = s.ball, x0 = b.x, y0 = b.y;
  const t = (s.stride = (s.stride ?? 0) + 1) % TOUCH;
  const wave = t < TOUCH_OUT ? div(t * 1000, TOUCH_OUT) : div((TOUCH - t) * 1000, TOUCH - TOUCH_OUT);
  const lead = s.ownerIdx ? (12 - p.co) * wave : 0; // ticks of his own run that the ball is ahead, ×1000
  b.x = p.x + div(p.fx * 360, 1000) + div(p.ax * lead, 1000); b.y = p.y + div(p.fy * 360, 1000) + div(p.ay * lead, 1000);
  b.z = 0; b.vx = p.ax; b.vy = p.ay; b.vz = 0;
  b.xf = b.yf = b.vxf = b.vyf = 0; // nothing of its last flight is left over
  if (!s.ownerIdx) b.y = clamp(b.y, KEEPER_LINE, H - KEEPER_LINE); // a keeper never carries it over a goal line
  else if (strikeFrame(s, x0, y0, 0)) { s.ownerTeam = s.ownerIdx = -1; p.cool = 6; } // run into a post: it comes off
}

const NET_DEPTH = 2 * M;

/**
 * The net, for a ball that was at (x0, y0, z0): one that crossed the goal line between the posts and under the
 * bar stays inside, soaked up by sides, back and roof; one that went past or over stays outside.
 */
function net(s: State, x0: number, y0: number, z0: number) {
  const b = s.ball, top = b.y < H / 2, line = top ? 0 : H;
  const depth = top ? line - b.y : b.y - line, depth0 = top ? line - y0 : y0 - line;
  if (depth <= 0 || depth0 > NET_DEPTH) return; // in front of the line, or coming from behind the goal
  // Where it was: behind the line already, or else where its path crossed it.
  const f = depth0 < 0 ? -depth0 : 0, from = (a: number, to: number) => a + div((to - a) * f, depth - depth0 || 1);
  const xc = from(x0, b.x), zc = from(z0, b.z);
  if (Math.abs(xc - W / 2) < GOAL_HALF && zc < CROSSBAR) {
    const back = NET_DEPTH - BALL_R;
    if (depth > back) { b.y = top ? -back : H + back; b.vy = -div(b.vy, 6); } // soft enough not to roll back out
    const lo = W / 2 - GOAL_HALF + BALL_R, hi = W / 2 + GOAL_HALF - BALL_R;
    if (b.x < lo || b.x > hi) { b.x = clamp(b.x, lo, hi); b.vx = -div(b.vx, 3); }
    if (b.z > CROSSBAR - BALL_R) { b.z = CROSSBAR - BALL_R; b.vz = Math.min(b.vz, 0); }
  } else if (depth > NET_DEPTH || b.z >= CROSSBAR) return;
  else if (Math.abs(xc - W / 2) < GOAL_HALF) { b.z = CROSSBAR; b.vz = 0; } // on the roof
  else if (Math.abs(b.x - W / 2) < GOAL_HALF + BALL_R) { // against the side netting from outside
    b.x = W / 2 + (xc < W / 2 ? -1 : 1) * (GOAL_HALF + BALL_R); b.vx = -div(b.vx, 3);
  }
}

/** Ball at (u, v) from the centre line of a post or bar, moving (du, dv): its new place and velocity, or null. */
function offRound(u: number, v: number, du: number, dv: number): [number, number, number, number] | null {
  const d2 = u * u + v * v, dot = u * du + v * dv;
  if (d2 >= HIT_R * HIT_R || dot >= 0) return null; // clear of it, or already on its way off
  const d = isqrt(d2) || 1, keep = (w: number) => div(w * FRAME_KEEP, 100);
  return [div(u * (HIT_R + 1), d), div(v * (HIT_R + 1), d), keep(du - div(2 * dot * u, d2)), keep(dv - div(2 * dot * v, d2))];
}

/** The ball has moved from (x0, y0, z0): swept along that path, it bounces off the first post or bar in the way. */
function strikeFrame(s: State, x0: number, y0: number, z0: number): boolean {
  const b = s.ball, gy = b.y < H / 2 ? 0 : H, dx = b.x - x0, dy = b.y - y0, dz = b.z - z0;
  if (Math.abs(y0 - gy) > HIT_R + Math.abs(dy)) return false;
  const n = 1 + div(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)), SWEEP), keep = (w: number) => div(w * FRAME_KEEP, 100);
  const bar = CROSSBAR + POST_R;
  for (let k = 1; k <= n; k++) {
    const x = x0 + div(dx * k, n), y = y0 + div(dy * k, n), z = z0 + div(dz * k, n);
    const post = W / 2 + (x < W / 2 ? -1 : 1) * (GOAL_HALF + POST_R);
    const p = z <= bar && offRound(x - post, y - gy, b.vx, b.vy);
    const c = !p && Math.abs(x - W / 2) <= GOAL_HALF + 2 * POST_R && offRound(y - gy, z - bar, b.vy, b.vz);
    if (!p && !c) continue;
    if (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > 40 * 40) s.frameHit = s.frame; // no clatter from a ball resting on it
    if (p) Object.assign(b, { x: post + p[0], y: gy + p[1], z: Math.max(0, z), vx: p[2], vy: p[3], vz: keep(b.vz) });
    else if (c) Object.assign(b, { x, y: gy + c[0], z: Math.max(0, bar + c[1]), vx: keep(b.vx), vy: c[2], vz: c[3] });
    b.xf = b.yf = b.vxf = b.vyf = 0;
    return true;
  }
  return false;
}

function freeBall(s: State) {
  const b = s.ball, pitch = PITCHES[s.pitch], x0 = b.x, y0 = b.y, z0 = b.z;
  let vx = b.vx * SUB + (b.vxf ?? 0), vy = b.vy * SUB + (b.vyf ?? 0);
  const mx = vx + (b.xf ?? 0), my = vy + (b.yf ?? 0);
  b.x += div(mx, SUB); b.y += div(my, SUB); b.z += b.vz;
  b.xf = mx % SUB; b.yf = my % SUB;
  if (strikeFrame(s, x0, y0, z0)) return net(s, x0, y0, z0);
  if (b.z > 0) {
    b.vz -= GRAVITY;
    vx = div(vx * 998, 1000); vy = div(vy * 998, 1000);
  } else {
    b.z = 0;
    if (b.vz < 0) {
      const kept = 100 * HARD_LANDING - pitch.bite * Math.min(-b.vz, HARD_LANDING);
      vx = div(vx * kept, 100 * HARD_LANDING); vy = div(vy * kept, 100 * HARD_LANDING);
      b.vz = -div(b.vz * pitch.bounce, 100);
      if (b.vz < 8) b.vz = 0;
    }
    if (b.vz === 0) { // rolling: the same loss of speed every tick, along its path
      const v = isqrt(vx * vx + vy * vy), left = Math.max(0, v - pitch.roll);
      vx = div(vx * left, v || 1); vy = div(vy * left, v || 1);
    }
  }
  b.vx = div(vx, SUB); b.vy = div(vy, SUB);
  b.vxf = vx % SUB; b.vyf = vy % SUB;
  net(s, x0, y0, z0);
}

function keeper(s: State, t: number) {
  const k = s.teams[t][0], b = s.ball, gy = ownGoalY(s, t), a = atk(s, t);
  if (s.ownerTeam === t && s.ownerIdx === 0) {
    k.vx = k.vy = 0; k.fx = 0; k.fy = a * 1000;
    // At his feet he can be tackled, so he does not wait: sooner still with an opponent within 6 m.
    const wait = !s.noHands ? 55 : s.teams[1 - t].some((o) => !o.off && dist2(o, k.x, k.y) < 6 * M * 6 * M) ? 8 : 30;
    if (++s.keeperHold > wait) {
      // Throw to the most forward team-mate nobody marks (no opponent within 7 m, at most 35 m away);
      // with nobody free, kick it long and high upfield. Never just drop it at the feet of a forward.
      const opp = s.teams[1 - t].filter((o) => !o.off);
      let best: Player | null = null;
      for (const q of s.teams[t].slice(1)) {
        if (q.off || q.down || (q.y + q.ay * 20 - k.y) * a < 0 || dist2(q, k.x, k.y) > 35 * M * 35 * M || dist2(q, k.x, k.y) < 6 * M * 6 * M) continue; // never back towards his goal
        if (opp.some((o) => dist2(o, q.x, q.y) < 7 * M * 7 * M)) continue;
        if (!best || (q.y - best.y) * a > 0) best = q;
      }
      const tx = best ? best.x + best.ax * 20 : clamp(k.x + rnd(s, 16 * M + 1) - 8 * M, 8 * M, W - 8 * M), ty = best ? best.y + best.ay * 20 : k.y + a * 42 * M;
      const dx = tx - k.x, dy = ty - k.y, d = isqrt(dx * dx + dy * dy) || 1;
      const speed = best ? clamp(rollSpeed(s, d, PASS_ARRIVE), 180, PASS_TOP) : 340;
      b.x = k.x + div(dx * 600, d); b.y = clamp(k.y + div(dy * 600, d), KEEPER_LINE, H - KEEPER_LINE); // released in front of him, not at his feet
      b.vx = div(dx * speed, d); b.vy = div(dy * speed, d); b.vz = best ? 60 : 170;
      s.ownerTeam = s.ownerIdx = -1; s.lastTouch = t; s.lastIdx = 0; k.cool = 12; s.keeperHold = 0; // just long enough not to catch his own throw
      s.release = s.noHands ? 0 : 24; // only a release from his hands is protected, not a clearance with his feet
      s.noHands = true; // nor may he take it in his hands again before another player has touched it
    }
    return;
  }
  if (s.pk && !s.pk.kicked) { k.vx = k.vy = 0; return; } // stays on the line until the kick
  const dist = Math.abs(b.y - gy);
  // A shot coming at goal: dive along the line to where the ball will cross it, faster than running.
  const incoming = gy === 0 ? -b.vy : b.vy;
  if (!s.pk && s.ownerTeam < 0 && incoming > 250 && dist < BOX_DEPTH) { // a penalty is a guess, not a read
    const xAt = b.x + div(b.vx * Math.abs(k.y - b.y), incoming);
    if (Math.abs(xAt - W / 2) < GOAL_HALF + M) { steer(s, k, xAt, k.y, div(runSpeed(s, k) * (20 + k.gk), 10)); return; }
  }
  let tx = clamp(b.x, W / 2 - GOAL_HALF, W / 2 + GOAL_HALF), ty = gy + a * M;
  if (s.pk) { // committed to the guessed side at the kick: a dive, not a read of the shot
    steer(s, k, W / 2 + s.pk.dive * div(GOAL_HALF * 6, 10), gy, div(runSpeed(s, k) * (20 + k.gk), 10));
    return;
  }
  else if (dist < BOX_DEPTH && Math.abs(b.x - W / 2) < BOX_HALF) {
    tx = clamp(b.x, W / 2 - AREA_HALF, W / 2 + AREA_HALF);
    // Out to narrow the angle, but never past a defender who has dropped behind him: he stays the last man.
    let depth = Math.min(div(dist * 45, 100), 6 * M);
    for (const [i, p] of s.teams[t].entries()) {
      if (i && !p.off && Math.abs(p.x - W / 2) < BOX_HALF) depth = Math.min(depth, depthOf(s, t, p.y) - M / 2);
    }
    ty = gy + a * Math.max(M, depth);
    // A team-mate's pass to him often stops short: he comes out and takes it.
    if (s.ownerTeam < 0 && s.lastTouch === t && s.passTo === 0) [tx, ty] = [b.x, b.y];
  }
  [tx, ty] = allowed(s, t, tx, ty); // at a free kick close to goal he stays on his line
  steer(s, k, tx, ty, runSpeed(s, k));
}

function keeperSave(s: State, t: number) {
  const k = s.teams[t][0], b = s.ball, gy = ownGoalY(s, t);
  if (k.off || s.ownerTeam === t || k.down || barred(s, t, 0) || takes(s, t, 0)) return;
  // Even a keeper who is still recovering blocks a ball struck straight at his body: it bounces off.
  if (k.cool && s.ownerTeam < 0 && b.z < 2 * M && dist2(k, b.x, b.y) < 380 * 380 && Math.abs(b.vy) > 120) {
    b.vy = atk(s, t) * Math.max(120, div(Math.abs(b.vy) * 3, 10)); b.vx = div(b.vx * 5, 10) + (b.x >= k.x ? 90 : -90); b.vz = 30; // away from goal
    keeperTouch(s, t);
    if (gy === 0 ? b.y < KEEPER_LINE : b.y > H - KEEPER_LINE) b.y = gy === 0 ? KEEPER_LINE : H - KEEPER_LINE;
    return;
  }
  // A pass from a team-mate (a back-pass) is simply collected, also right after the keeper's own throw.
  const backPass = s.ownerTeam < 0 && s.lastTouch === t && s.lastIdx !== 0;
  if (k.cool && !backPass) return;
  if (Math.abs(b.y - gy) > BOX_DEPTH || Math.abs(b.x - W / 2) > BOX_HALF) return;
  // At full stretch he only turns a shot away; a ball he can take in his hands is nearer.
  const d2 = dist2(k, b.x, b.y), stretch = d2 > 1500 * 1500, towardGoal = (gy === 0 ? -b.vy : b.vy) > 150;
  if (d2 > 2300 * 2300 || b.z > CROSSBAR + 200 || (stretch && (!towardGoal || s.lastTouch === t))) return;
  if (s.ownerTeam >= 0 && d2 > 600 * 600) return; // only snatch from a dribbler up close
  if (s.ownerTeam < 0 && s.lastTouch === t && s.noHands) { // Law 12: he takes it down with his feet, facing upfield
    if (b.z > CHEST) return;
    k.fx = 0; k.fy = atk(s, t) * 1000;
    keeperTouch(s, t);
    give(s, t, 0);
    s.noHands = true;
    return;
  }
  const speed = isqrt(b.vx * b.vx + b.vy * b.vy);
  // How far from the keeper the ball will fly past (its path, not where it is now): a shot at the
  // body is easy, one into the corner needs a full stretch. Harder shots and weaker keepers save less.
  const reach = speed ? div(Math.abs((k.x - b.x) * b.vy - (k.y - b.y) * b.vx), speed) : isqrt(d2);
  const chance = clamp(97 + (k.gk - 5) * 4 - div(Math.max(0, speed - 300), 18) - div(reach, 60) - (s.pk ? 30 : 0), 10, 98);
  // Beaten. Missing a dribbler only costs a moment: the keeper must still be able to block the shot that follows.
  // A penalty is one chance only.
  if (!backPass && rnd(s, 100) >= chance) { k.cool = s.pk ? 90 : s.ownerTeam >= 0 ? 10 : 14; return; }
  if (towardGoal && !backPass && !s.set?.indirect) onTarget(s, 1 - t);
  // He got to it before it crossed the line: the ball stays in play.
  if (gy === 0 ? b.y < KEEPER_LINE : b.y > H - KEEPER_LINE) b.y = gy === 0 ? KEEPER_LINE : H - KEEPER_LINE;
  if (speed > 270 || stretch) {
    // Parried wide, towards the nearer post and beyond, not back into the middle of the box.
    const wide = b.x >= W / 2 ? 1 : -1, aside = Math.abs(b.x - W / 2), post = Math.max(M, GOAL_HALF + POST_R + BALL_R - aside);
    b.vx = wide * (160 + rnd(s, 120)) + div(b.vx, 4); b.vz = 45;
    // A shot near a post is tipped round it for a corner, reaching the goal line well wide: only when that
    // takes no more speed than the ball came with.
    const tip = div(Math.abs(b.vx) * Math.abs(b.y - gy), 3 * post);
    b.vy = atk(s, t) * (towardGoal && aside > GOAL_HALF / 2 && tip <= speed ? -tip : Math.max(140, div(Math.abs(b.vy) * 3, 10)));
    s.ownerTeam = s.ownerIdx = -1; keeperTouch(s, t); k.cool = 14;
    say(s, 'parry');
    return;
  }
  if (speed > 200) say(s, 'save');
  keeperTouch(s, t);
  give(s, t, 0);
}

function keeperTouch(s: State, t: number) {
  // Blocking his own side's kick does not free his hands.
  if (s.lastTouch !== t) { s.shot = { team: s.lastTouch, idx: s.lastIdx }; s.noHands = false; }
  else if (s.lastIdx) s.shot = null;
  s.lastTouch = t; s.lastIdx = 0;
  s.passTo = -1; // the pass is over
}

/** A save or a goal is an attempt on target even when it was not struck as a shot (a cross, a deflection). */
function onTarget(s: State, t: number) {
  s.stats.onTarget[t]++;
  s.stats.shots[t] = Math.max(s.stats.shots[t], s.stats.onTarget[t]);
}

/** Law 3: a match does not go on when a team has fewer than seven players. */
export const tooFew = (s: State, t: number) => s.teams[t].filter((p) => !p.off).length < 7;

/** The team loses 0:3, or by the score of the moment if that is at least as bad for it. */
function forfeit(s: State, t: number) {
  if (s.score[1 - t] - s.score[t] < 3) { s.score[t] = 0; s.score[1 - t] = 3; }
  placeBall(s, W / 2, H / 2);
  s.phase = 'end';
  say(s, 'end');
}

/** DOGSO: the victim has the ball, faces team t's goal from near and central, and only the keeper is left to stop him. */
function obviousChance(s: State, t: number, slider: Player, victim: Player): boolean {
  const a = atk(s, 1 - t);
  return s.ownerTeam === 1 - t && s.ownerIdx > 0 && s.teams[1 - t][s.ownerIdx] === victim && victim.fy * a > 0
    && Math.abs(victim.y - ownGoalY(s, t)) < DOGSO_DEPTH && Math.abs(victim.x - W / 2) < BOX_HALF
    && !s.teams[t].some((q, i) => i > 0 && q !== slider && !q.off && !q.down
      && (q.y - victim.y) * a > 0 && Math.abs(q.x - victim.x) < DOGSO_COVER);
}

function foul(s: State, t: number, slider: Player, victim: Player) {
  const f = 1 - t;
  s.stats.fouls[t]++;
  victim.down = 45; victim.fell = 1;
  const gy = ownGoalY(s, t);
  const spotKick = inBox(victim.x, victim.y, gy, 0); // where it happened, not where the ball is; the lines are in (Law 1)
  // A slide is an attempt to play the ball: DOGSO giving a penalty is only a yellow.
  const dogso = obviousChance(s, t, slider, victim), r = rnd(s, 1000);
  const straight = dogso ? !spotKick : r < 3;
  const booked = !straight && (dogso || r < 100);
  const book = (red: number, second: number) => (s.stats.cards ??= []).push( // ??=: highlights saved before cards were recorded
    { t, n: slider.n, min: Math.max(1, minute(s)), red, second });
  if (straight || (booked && slider.yel > 0)) {
    if (booked) s.stats.yellow[t]++;
    s.stats.red[t]++;
    book(1, booked ? 1 : 0);
    slider.off = 1; slider.x = -4 * M; slider.vx = slider.vy = slider.ax = slider.ay = 0; slider.slide = 0;
    say(s, 'red');
  } else if (booked) {
    slider.yel++; s.stats.yellow[t]++;
    book(0, 0);
    say(s, 'yellow');
  } else say(s, 'foul');
  if (tooFew(s, t)) return forfeit(s, t);
  const x = clamp(victim.x, M, W - M), y = clamp(victim.y, M, H - M);
  if (spotKick) out(s, f, 'penalty', W / 2, gy + atk(s, t) * PEN_SPOT, 'penalty');
  else out(s, f, 'free', x, y, s.event === 'foul' || !s.event ? 'free' : s.event);
}

/** Sliding man i of team t reaches the ball or takes a man down; true when the whistle goes. */
function tackle(s: State, t: number, i: number, keeperHasBall: boolean): boolean {
  const b = s.ball, p = s.teams[t][i];
  const o = s.ownerTeam === 1 - t ? s.teams[1 - t][s.ownerIdx] : null;
  // A ball in the keeper's hands cannot be played: a slide into him is always a foul (Law 12).
  const nearBall = s.ownerTeam !== t && !(o && keeperHasBall) && b.z < 600 && dist2(p, b.x, b.y) < 650 * 650;
  if (!nearBall) {
    if (p.played || s.pk) return false;
    // A man without the ball has to be in his way: brushing past one behind him is nothing.
    const ahead = (q: Player) => (q.x - p.x) * p.fx + (q.y - p.y) * p.fy > 0;
    const hit = s.teams[1 - t].find((q) => !q.off && !q.down && !q.slide
      && dist2(p, q.x, q.y) < (q === o ? HIT_OWNER : HIT_MAN) ** 2 && (q === o || ahead(q)));
    if (hit && goalBound(s, 1 - t)) { // no whistle takes a goal away: live() gives the foul if none comes
      s.adv ??= { t, i, v: s.teams[1 - t].indexOf(hit) };
      p.played = true; hit.down = GOAL_BOUND; hit.fell = 1; // he lies there until it is settled
    } else if (hit) { foul(s, t, p, hit); return true; }
    return false;
  }
  if (o && rnd(s, 100) < 30 - p.ta * 3) { foul(s, t, p, o); return true; } // mistimed
  if (offence(s, t, i)) return true;
  if (o) { o.down = 30; o.fell = 1; }
  s.ownerTeam = s.ownerIdx = -1; p.played = true;
  b.vx = div(p.fx * 200, 1000); b.vy = div(p.fy * 200, 1000); b.vz = 20;
  s.lastTouch = t; s.lastIdx = i; p.cool = 10; s.noHands = false;
  judge(s);
  return false;
}

function contest(s: State) {
  const b = s.ball;
  if (s.release) s.release--;
  if (restartWaits(s) || overLine(b)) return; // nobody tackles, wins or is fouled at a ball not yet kicked, or out of play
  keeperSave(s, 0);
  keeperSave(s, 1);
  const keeperHasBall = s.ownerIdx === 0 && !s.noHands; // in his hands
  for (let t = 0; t < 2 && s.phase === 'play'; t++) {
    for (let i = 1; i < 11; i++) {
      const p = s.teams[t][i];
      if (p.slide && !p.off && !barred(s, t, i) && tackle(s, t, i, keeperHasBall)) return; // a whistle
    }
  }
  if (s.ownerTeam >= 0 && !keeperHasBall && !s.pk) {
    const o = 1 - s.ownerTeam, owner = s.teams[s.ownerTeam][s.ownerIdx];
    for (let i = 1; i < 11; i++) {
      const q = s.teams[o][i];
      if (q.off || q.down || q.slide || barred(s, o, i) || dist2(q, b.x, b.y) > 420 * 420 || rnd(s, 1000) >= 22 + q.ta * 3 - owner.co * 2) continue;
      owner.cool = 25;
      give(s, o, i);
      break;
    }
  }
  if (s.ownerTeam < 0 && b.z >= 900 && b.z <= 2600 && !s.pk) header(s);
  if (s.phase === 'play' && s.ownerTeam < 0 && b.z < 800 && !(s.pk && s.period === 4)) {
    let bt = -1, bi = -1, bd = REACH * REACH;
    for (let t = 0; t < 2; t++) {
      for (let i = 1; i < 11; i++) {
        const p = s.teams[t][i], d = dist2(p, b.x, b.y);
        if (s.release && t !== s.lastTouch) continue; // the keeper's release: opponents must wait
        if (active(p) && !p.down && !p.slide && !p.cool && !barred(s, t, i) && !leaves(s, t, i) && d < bd) { bd = d; bt = t; bi = i; }
      }
    }
    if (bt >= 0 && !offence(s, bt, bi)) receive(s, bt, bi);
  }
}

/**
 * The first touch. A slow ball is taken; a fast one comes off him and runs loose, the less far the better his
 * control: a good one sends it on a step the way he faces, a poor one lets it rebound metres away.
 */
function receive(s: State, t: number, i: number) {
  const b = s.ball, p = s.teams[t][i], speed = isqrt(b.vx * b.vx + b.vy * b.vy);
  if (speed <= CLEAN) return give(s, t, i);
  const rest = div((speed - CLEAN / 2) * (11 - p.co), 20), ux = div(b.vx * 1000, speed), uy = div(b.vy * 1000, speed);
  const wild = (10 - p.co) * 100, skew = rnd(s, 2 * wild + 1) - wild;
  const dx = p.fx * p.co - ux * (9 - p.co) - div(uy * skew, 100), dy = p.fy * p.co - uy * (9 - p.co) + div(ux * skew, 100);
  const len = isqrt(dx * dx + dy * dy) || 1;
  b.vx = p.ax + div(dx * rest, len); b.vy = p.ay + div(dy * rest, len); b.vz = 15;
  // Off an opponent's ball the keeper may use his hands; a team-mate's kick stays one until it is played.
  if (s.lastTouch !== t) s.noHands = false;
  s.lastTouch = t; s.lastIdx = i; p.cool = 6; s.after = null; s.touched = s.frame;
  if (i > 0) s.controlled[t] = i;
  judge(s);
}

function header(s: State) {
  const b = s.ball;
  let bt = -1, bi = -1, bd = 600 * 600;
  for (let t = 0; t < 2; t++) {
    if (s.release && t !== s.lastTouch) continue; // no heading the keeper's kick right off his boot
    for (let i = 1; i < 11; i++) {
      const p = s.teams[t][i], d = dist2(p, b.x, b.y);
      if (active(p) && !p.down && !p.slide && !p.cool && !barred(s, t, i) && !leaves(s, t, i) && d < bd) { bd = d; bt = t; bi = i; }
    }
  }
  if (bt < 0) return;
  // His own side takes a throw-in down instead of heading it, often straight back into touch.
  if (s.set?.type === 'throw' && s.set.team === bt) { if (b.z < CHEST) receive(s, bt, bi); return; }
  if (offence(s, bt, bi)) return;
  const p = s.teams[bt][bi];
  let dx = bi === s.controlled[bt] ? p.fx : 0, dy = bi === s.controlled[bt] ? p.fy : atk(s, bt) * 1000;
  const aim = goalAim(s, bt, { ...p, fx: dx || 0, fy: dy }, b, p.he);
  if (aim) { dx = aim[0] - b.x; dy = aim[1] - b.y; s.stats.shots[bt]++; }
  const len = isqrt(dx * dx + dy * dy) || 1, speed = 150 + p.he * 16;
  b.vx = div(dx * speed, len); b.vy = div(dy * speed, len); b.vz = 25;
  s.lastTouch = bt; s.lastIdx = bi; p.cool = 14; s.noHands = false;
  judge(s);
}

const OUT_ROLL = 30;

/** The whole ball is over a touchline or a goal line. */
const overLine = (b: Ball) => b.x < -OUT || b.x > W + OUT || b.y < -OUT || b.y > H + OUT;

function out(s: State, team: number, type: RestartType, x: number, y: number, label: EventCode, idx = -1) {
  if (idx < 0) idx = nearestOutfield(s, team, x, y, -1);
  const crossed = type === 'throw' || type === 'corner' || type === 'goalkick';
  s.phase = 'out'; s.timer = type === 'penalty' ? 90 : crossed ? 60 + OUT_ROLL : 60; s.restart = { type, team, idx, x, y };
  if (s.penaltyKick && s.tick >= periodEnd(s)) return endPeriod(s); // time was up: no restart after the penalty
  for (const p of s.teams.flat()) if (p.slide) p.slide = p.ax = p.ay = 0; // the whistle ends every slide
  if (crossed) { s.ownerTeam = s.ownerIdx = -1; s.after = null; } // ball rolls on over the line first (see deadBall)
  else placeBall(s, x, y);
  say(s, label);
}

function rules(s: State) {
  const b = s.ball;
  if (s.period === 4 && s.pk) {
    const inGoal = b.y < -OUT && Math.abs(b.x - W / 2) < GOAL_HALF && b.z < CROSSBAR;
    const stopped = s.pk.kicked && (s.pk.t > 200 || (b.vx === 0 && b.vy === 0 && b.vz === 0) || s.ownerIdx === 0);
    if (inGoal) penaltyResult(s, true);
    else if (b.y < -OUT || b.x < -OUT || b.x > W + OUT || stopped) penaltyResult(s, false);
    return;
  }
  if (s.pk && s.pk.kicked && s.pk.t > 30) s.pk = null; // penalty taken: play on
  if (!overLine(b)) return;
  if (b.x < -OUT || b.x > W + OUT) return out(s, 1 - s.lastTouch, 'throw', clamp(b.x, 0, W), clamp(b.y, 0, H), 'throw');
  const end = b.y < 0 ? (s.sides[0] === -1 ? 1 : 0) : s.sides[0] === -1 ? 0 : 1; // team defending this end
  // Laws 13, 15: no goal straight from a throw-in or an indirect free kick (s.set lasts until another player
  // touches the ball): goal kick or corner.
  if (Math.abs(b.x - W / 2) < GOAL_HALF && b.z < CROSSBAR && s.set?.type !== 'throw' && !s.set?.indirect) {
    // In off the keeper it is still the shooter's goal.
    const shot = s.lastTouch === end && !s.lastIdx ? (s.penaltyKick ?? s.shot) : null;
    const by = shot && shot.team !== end ? shot : { team: s.lastTouch, idx: s.lastIdx };
    const pen = s.penaltyKick?.team === by.team && s.penaltyKick.idx === by.idx ? 1 : 0;
    const scorer = 1 - end, scorerPlayer = s.teams[by.team][by.idx];
    s.score[scorer]++;
    onTarget(s, scorer);
    s.stats.goals.push({ t: scorer, n: scorerPlayer ? scorerPlayer.n : 0, min: Math.max(1, minute(s)), og: by.team === end ? 1 : 0, pen });
    s.phase = 'goal'; s.timer = 150; s.kickoffTeam = end; s.pk = null;
    s.ownerTeam = s.ownerIdx = -1;
    say(s, 'goal');
    return;
  }
  const gy = ownGoalY(s, end);
  if (s.lastTouch === end) { s.stats.corners[1 - end]++; out(s, 1 - end, 'corner', b.x < W / 2 ? 0 : W, gy, 'corner'); }
  else out(s, end, 'goalkick', W / 2, gy + atk(s, end) * AREA_DEPTH, 'goalkick', 0);
}
