// Canvas renderer: top-down pitch with a slight oblique look (height draws upward).
// Reads state only; camera smoothing lives here and never feeds back into the sim.
import {
  type State, type Player, W, H, M, GOAL_HALF, CROSSBAR, BOX_HALF, BOX_DEPTH,
  AREA_HALF, AREA_DEPTH, CIRCLE_R, PEN_SPOT, LINE_HALF, minute, restartWaits, passTarget, offsideLine,
} from './sim.ts';
import { type Controls, STICK_R, PAUSE_BTN, MIC_BTN, SHOT_BTN, PASS_BTN, inset, place } from './input.ts';
import type { MatchInfo } from './store.ts';
import { t, EVENT_TEXT } from './i18n.ts';

export interface View { humans: number[]; overlay: string; replay: string; voice?: { muted: boolean; state: string }; live?: string }

// Grass stripe colours per pitch surface (see PITCHES).
const GRASS = [['#a7c4c9', '#b7d2d6'], ['#5b6b2f', '#66763a'], ['#23773a', '#2a8342'], ['#2c8a41', '#349649'], ['#2f9a45', '#37a94f'], ['#579527', '#629f33'], ['#74983a', '#80a342']];
const INK = '#0b1f17', SUN = '#ffd21f', WHITE = '#fff', RED = '#e5382a';
const MARK = [SUN, '#22d3ee']; // ring and triangle of player one and two
/** Players are drawn in the units of the mock-up: 70 of them tall, feet at 0. */
const U = M / 26;
const XC = '"Saira XC", "Arial Narrow", sans-serif', SC = '"Saira SC", "Arial Narrow", sans-serif';
// Canvas text does not ask for a web font by itself.
for (const font of [`800 20px ${XC}`, `600 20px ${SC}`]) globalThis.document?.fonts?.load(font, 'Aą').catch(() => {});
const cam = { x: W / 2, y: H / 2 };
/** The offside line as it stood when the ball was last played, shown after the whistle. */
const offside = { key: -1, y: 0 };

/** Metres of pitch shown top to bottom [portrait, landscape] per camera option: far, normal, close. */
export const ZOOM = [[44, 24], [36, 21], [30, 18]];
let zoom = 1;
export const setZoom = (z: number) => { zoom = ZOOM[z] ? z : 1; };

export function render(ctx: CanvasRenderingContext2D, s: State, info: MatchInfo, c: Controls, view: View) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height, dpr = devicePixelRatio || 1;
  // px per unit: the camera decides how big the players look.
  const [portrait, landscape] = ZOOM[zoom];
  const k = cw > ch ? ch / (landscape * M) : ch / (portrait * M);
  const b = s.ball;
  cam.x += (b.x - cam.x) * 0.12;
  cam.y += (b.y - b.z - cam.y) * 0.12;
  const hw = cw / 2 / k, hh = ch / 2 / k, mg = 6 * M;
  cam.x = hw * 2 > W + 2 * mg ? W / 2 : Math.min(Math.max(cam.x, hw - mg), W + mg - hw);
  cam.y = hh * 2 > H + 2 * mg ? H / 2 : Math.min(Math.max(cam.y, hh - mg), H + mg - hh);
  const sees: Rect = [cam.x - hw, cam.y - hh, cam.x + hw, cam.y + hh];

  ctx.setTransform(k, 0, 0, k, cw / 2 - cam.x * k, ch / 2 - cam.y * k);
  surroundings(ctx, info, sees);
  pitch(ctx, s.pitch);
  const event = s.frame - s.eventFrame;
  offsideMark(ctx, s, sees, event);
  const aim = humanAim(s, view);
  for (const { team, from, to } of aim) targetMark(ctx, s, team, from, to);
  const things: [number, () => void][] = [[ballDepth(s), () => ball(ctx, s)]];
  s.teams.forEach((team, t) => team.forEach((p, i) => { if (!p.off) things.push([p.y, () => player(ctx, s, info, view, p, t, i)]); }));
  things.sort((a, z) => a[0] - z[0]).forEach(([, draw]) => draw());
  goalFrame(ctx, H); // near crossbar is drawn over players
  restartArrow(ctx, s, view);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // the screen layer is laid out in CSS px
  hud(ctx, s, info, cw / dpr, ch / dpr, view);
  if (c.touch && !view.overlay && !view.replay && !view.live) touchControls(ctx, c, ch / dpr);
}

type Rect = [left: number, top: number, right: number, bottom: number];
type Spot = { x: number; y: number };

/** For every human with the ball in open play or at a restart: the team-mate a pass would go to now. */
function humanAim(s: State, view: View) {
  const out: { team: number; from: Spot; to: Spot }[] = [];
  view.humans.forEach((human, t) => {
    const i = s.controlled[t];
    if (!human || s.phase !== 'play' || s.pk || s.ownerTeam !== t || s.ownerIdx !== i) return;
    if (s.hold[t] >= 9 && !inHands(s)) return; // a shot is being charged
    const to = passTarget(s, t, s.teams[t][i]);
    if (to) out.push({ team: t, from: s.ball, to });
  });
  return out;
}

/** Dashed ring under the pass target and, in open play, a dotted line to him. */
function targetMark(ctx: CanvasRenderingContext2D, s: State, team: number, from: Spot, to: Spot) {
  ctx.save();
  ctx.lineCap = 'round';
  if (!(restartWaits(s) && s.set!.team === team)) { // at a restart the arrow says it
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1, stop = Math.max(0, d - 1.1 * M) / d;
    ctx.setLineDash([0.02 * M, 0.45 * M]);
    ctx.beginPath(); ctx.moveTo(from.x, from.y);
    ctx.lineTo(from.x + (to.x - from.x) * stop, from.y + (to.y - from.y) * stop);
    inked(ctx, WHITE, 0.17 * M, 0.27 * M);
  }
  ctx.translate(to.x, to.y); ctx.scale(U, U);
  ctx.setLineDash([7, 6]);
  ctx.beginPath(); ctx.ellipse(0, 0, 24, 10.5, 0, 0, Math.PI * 2);
  inked(ctx, WHITE, 3, 6);
  ctx.restore();
}

/** Strokes the current path in a colour over an ink edge, so it reads on every surface. */
function inked(ctx: CanvasRenderingContext2D, color: string, width: number, edge: number) {
  ctx.strokeStyle = INK; ctx.lineWidth = edge; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

/** A restart waiting for a human's kick: an arrow from the ball where it will go. */
function restartArrow(ctx: CanvasRenderingContext2D, s: State, view: View) {
  const r = s.set;
  if (!restartWaits(s) || !view.humans[r!.team] || r!.idx !== s.controlled[r!.team]) return;
  const p = s.teams[r!.team][r!.idx], b = s.ball;
  const to = humanAim(s, view).find((a) => a.team === r!.team)?.to;
  let dx = to ? to.x - b.x : p.fx, dy = to ? to.y - b.y : p.fy;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d; dy /= d;
  const start = 0.8 * M + Math.max(0, -dy) * 2.8 * M; // aimed up the screen it starts above the taker
  const len = Math.max(start + 1.8 * M, to ? Math.min(d - 1.2 * M, 6 * M) : 4 * M);
  const at = (along: number, side = 0): [number, number] => [b.x + dx * along - dy * side, b.y + dy * along + dx * side];
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(...at(start)); ctx.lineTo(...at(len - 0.4 * M));
  inked(ctx, SUN, 0.23 * M, 0.42 * M);
  ctx.beginPath(); ctx.moveTo(...at(len + 0.25 * M)); ctx.lineTo(...at(len - 0.5 * M, 0.45 * M)); ctx.lineTo(...at(len - 0.5 * M, -0.45 * M)); ctx.closePath();
  ctx.lineWidth = 0.18 * M; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = SUN; ctx.fill();
  ctx.restore();
}

/** After an offside whistle: the offside line and the shaded ground beyond it, for 1.5 s. */
function offsideMark(ctx: CanvasRenderingContext2D, s: State, [left, top, right, bottom]: Rect, age: number) {
  const shown = s.event === 'offside' && age < 90;
  const key = s.lastTouch * 32 + s.lastIdx;
  if (!shown && s.offside && s.offsideTeam === s.lastTouch && (s.ownerTeam >= 0 || key !== offside.key)) {
    Object.assign(offside, { key, y: offsideLine(s, s.lastTouch) });
  }
  if (!shown) return;
  const y = offside.y, up = s.sides[s.offsideTeam ?? 0] === -1;
  ctx.fillStyle = 'rgba(11,31,23,0.16)';
  ctx.fillRect(left, up ? top : y, right - left, up ? y - top : bottom - y);
  ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y);
  inked(ctx, SUN, 0.2 * M, 0.36 * M);
}

// Surroundings: a margin of grass, the advertising boards, then the crowd.
const SIDE = 1.2 * M, END = 0.7 * M, BOARD = M, FAR = 14 * M;

function surroundings(ctx: CanvasRenderingContext2D, info: MatchInfo, sees: Rect) {
  const x = SIDE + BOARD, y = END + BOARD;
  ctx.fillStyle = crowd(ctx, info.kits[0].shirt, info.kits[1].shirt);
  ctx.fillRect(-FAR, -FAR, W + 2 * FAR, FAR - y);
  ctx.fillRect(-FAR, H + y, W + 2 * FAR, FAR - y);
  ctx.fillRect(-FAR, -y, FAR - x, H + 2 * y);
  ctx.fillRect(W + x, -y, FAR - x, H + 2 * y);
  boards(ctx, info, sees);
}

let crowdCache: { key: string; pattern: CanvasPattern } | null = null;

/** Spectators as dots, mostly in both teams' colours: one small tile repeated. */
function crowd(ctx: CanvasRenderingContext2D, home: string, away: string): CanvasPattern {
  if (crowdCache?.key === home + away) return crowdCache.pattern;
  const tile = document.createElement('canvas'), colours = [home, away, home, away, '#f4fff6', RED, '#8a5433', '#f1c79b'];
  tile.width = 128; tile.height = 104; // 8 × 8 dots, drawn at twice the size
  const g = tile.getContext('2d')!;
  g.fillStyle = '#10291f'; g.fillRect(0, 0, 128, 104);
  g.globalAlpha = 0.55;
  for (let row = 0; row < 8; row++) for (let i = 0; i < 8; i++) {
    const x = i * 16 + (row % 2) * 8 + 4, y = row * 13 + 6;
    g.fillStyle = colours[(i * 5 + row * 3 + ((i * row) % 7)) % colours.length];
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
  }
  const pattern = ctx.createPattern(tile, 'repeat')!;
  pattern.setTransform(new DOMMatrix().scale(M / 30));
  crowdCache = { key: home + away, pattern };
  return pattern;
}

function pitch(ctx: CanvasRenderingContext2D, surface: number) {
  const [a, b] = GRASS[surface] ?? GRASS[4];
  ctx.fillStyle = a; ctx.fillRect(-SIDE, -END, W + 2 * SIDE, H + 2 * END);
  ctx.fillStyle = b;
  for (let y = 0; y < H + END; y += 10 * M) ctx.fillRect(-SIDE, y, W + 2 * SIDE, Math.min(5 * M, H + END - y));
  ctx.strokeStyle = surface === 0 ? 'rgba(80,90,120,0.8)' : '#f4fff6';
  ctx.lineWidth = 2 * LINE_HALF;
  ctx.strokeRect(0, 0, W, H);
  line(ctx, 0, H / 2, W, H / 2);
  circle(ctx, W / 2, H / 2, CIRCLE_R, false);
  circle(ctx, W / 2, H / 2, 0.25 * M, true);
  for (const [gy, d] of [[0, 1], [H, -1]]) {
    ctx.strokeRect(W / 2 - BOX_HALF, Math.min(gy, gy + d * BOX_DEPTH), BOX_HALF * 2, BOX_DEPTH);
    ctx.strokeRect(W / 2 - AREA_HALF, Math.min(gy, gy + d * AREA_DEPTH), AREA_HALF * 2, AREA_DEPTH);
    circle(ctx, W / 2, gy + d * PEN_SPOT, 0.25 * M, true);
    ctx.beginPath();
    const a2 = Math.acos((BOX_DEPTH - PEN_SPOT) / CIRCLE_R);
    if (d > 0) ctx.arc(W / 2, gy + PEN_SPOT, CIRCLE_R, Math.PI / 2 - a2, Math.PI / 2 + a2);
    else ctx.arc(W / 2, gy - PEN_SPOT, CIRCLE_R, -Math.PI / 2 - a2, -Math.PI / 2 + a2);
    ctx.stroke();
  }
  net(ctx, W / 2 - GOAL_HALF, -CROSSBAR - M, GOAL_HALF * 2, CROSSBAR + M);
  net(ctx, W / 2 - GOAL_HALF, H - CROSSBAR, GOAL_HALF * 2, 2 * M + CROSSBAR);
  goalFrame(ctx, 0);
}

/** Advertising boards round the pitch: the home side's sponsors left and top, the away side's right and bottom. */
function boards(ctx: CanvasRenderingContext2D, info: MatchInfo, [left, top, right, bottom]: Rect) {
  const x = SIDE + BOARD, y = END + BOARD, step = 6 * M;
  const names = (side: number) => (info.sponsors?.[side]?.length ? info.sponsors[side] : ['KICKABOUT']);
  ctx.fillStyle = INK;
  ctx.fillRect(-x, -y, W + 2 * x, BOARD);
  ctx.fillRect(-x, H + END, W + 2 * x, BOARD);
  ctx.fillRect(-x, -END, BOARD, H + 2 * END);
  ctx.fillRect(W + SIDE, -END, BOARD, H + 2 * END);
  ctx.font = `800 ${0.75 * M}px ${XC}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const write = (side: number, i: number, cx: number, cy: number, turn: number) => {
    if (cx < left - step || cx > right + step || cy < top - step || cy > bottom + step) return;
    const list = names(side);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(turn);
    ctx.fillStyle = i % 2 ? WHITE : SUN; ctx.fillText(list[i % list.length].toUpperCase(), 0, 0, step - M);
    ctx.restore();
  };
  for (let i = 0; (i + 0.5) * step < W; i++) {
    write(0, i, (i + 0.5) * step, -END - BOARD / 2, 0);
    write(1, i, (i + 0.5) * step, H + END + BOARD / 2, 0);
  }
  for (let i = 0; (i + 0.5) * step < H; i++) {
    write(0, i, -SIDE - BOARD / 2, (i + 0.5) * step, -Math.PI / 2);
    write(1, i, W + SIDE + BOARD / 2, (i + 0.5) * step, Math.PI / 2);
  }
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
}

/** Goal net behind the frame: a dark veil with a thin square mesh. */
function net(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const step = 0.5 * M;
  ctx.fillStyle = 'rgba(4,20,13,0.35)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 0.05 * M;
  ctx.beginPath();
  for (let i = x; i <= x + w + 1; i += step) { ctx.moveTo(i, y); ctx.lineTo(i, y + h); }
  for (let j = y; j <= y + h + 1; j += step) { ctx.moveTo(x, j); ctx.lineTo(x + w, j); }
  ctx.stroke();
}

function goalFrame(ctx: CanvasRenderingContext2D, gy: number) {
  ctx.beginPath();
  ctx.moveTo(W / 2 - GOAL_HALF, gy);
  ctx.lineTo(W / 2 - GOAL_HALF, gy - CROSSBAR);
  ctx.lineTo(W / 2 + GOAL_HALF, gy - CROSSBAR);
  ctx.lineTo(W / 2 + GOAL_HALF, gy);
  ctx.lineJoin = 'round';
  inked(ctx, WHITE, 0.22 * M, 0.36 * M);
  ctx.lineJoin = 'miter';
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: boolean) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill(); } else ctx.stroke();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
}

/** The ball waits for a throw-in: the taker holds it above his head. */
const inHands = (s: State) => restartWaits(s) && s.set!.type === 'throw';

interface Look { shirt: string; shorts: string; ink: string; skin: string; hair: string; style: number }

const SKINS = ['#f1c79b', '#c98a5a', '#8a5433', '#e3ad7c'];
const HAIRS = ['#22150f', '#6b3d1c', '#d9a441', '#111418', '#7a2e12', '#3b2416', '#e0c48a', '#8a5a2b'];

/** Kit and person: the keeper in his own colour with dark shorts; skin and hair fixed per player. */
function look(info: MatchInfo, p: Player, t: number, i: number): Look {
  const shirt = i === 0 ? info.keepers[t] : info.kits[t].shirt, seed = p.n * 7 + t * 5;
  return {
    shirt, shorts: i === 0 ? INK : info.kits[t].shorts, ink: onColour(shirt),
    skin: SKINS[(p.n * 5 + t * 3 + (p.n >> 2)) % SKINS.length], hair: HAIRS[seed % HAIRS.length], style: (seed >> 3) % 4,
  };
}

/** Dark or light writing, whichever reads on the colour. */
function onColour(hex: string): string {
  const c = parseInt(hex.slice(1), 16);
  return ((c >> 16) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114) / 1000 > 150 ? INK : WHITE;
}

/** A round-capped limb with the dark outline. */
function limb(ctx: CanvasRenderingContext2D, color: string, width: number, edge: number, ...points: [number, number][]) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  inked(ctx, color, width, width + edge);
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
}

/** Fills a shape and draws its dark outline. */
function solid(ctx: CanvasRenderingContext2D, path: Path2D, color: string) {
  ctx.fillStyle = color; ctx.fill(path);
  ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(path);
  ctx.lineJoin = 'miter';
}

// Shapes from the mock-up, in U with the feet at (0, 0).
let shapes: { shorts: Path2D; shirt: Path2D; collar: Path2D; down: Path2D; up: Path2D; side: Path2D; mark: Path2D } | null = null;
const shape = () => (shapes ??= { // built on first use: Path2D exists only in a browser
  shorts: new Path2D('M-10 -28h20l1.5 13h-10l-1.5 -5l-1.5 5h-10z'),
  shirt: new Path2D('M-6 -48h12l10 5l3 8l-7 2.5l-1 -2v9.5h-22v-9.5l-1 2l-7 -2.5l3 -8z'),
  collar: new Path2D('M-6 -48q6 6 12 0'),
  down: new Path2D('M-10.5 -59a10.5 10.5 0 0 1 21 0q-2.5 -3.5 -10.5 -3.5t-10.5 3.5z'), // hair seen from the front
  up: new Path2D('M-10 -57a10.5 10.5 0 1 1 20 0q-2 5 -10 5t-10 -5z'), // from behind
  side: new Path2D('M9.5 -64.5A10.5 10.5 0 1 0 -7.5 -52.7Q-2 -55 -1.5 -61Q4 -62.5 9.5 -64.5z'), // looking right
  mark: new Path2D('M0 -76l-9 -12h18z'),
});

/** Head and hair only, centred at (0, -60). Styles: short, curly, long, buzz cut. */
function head(ctx: CanvasRenderingContext2D, fx: number, fy: number, { skin, hair, style }: Look) {
  const disc = new Path2D();
  disc.arc(0, -60, 10.5, 0, Math.PI * 2);
  if (style === 2) ellipse(ctx, 0, -54, 11.5, 8, hair); // long: down to the shoulders
  ctx.fillStyle = skin; ctx.fill(disc);
  ctx.save();
  if (style === 3) ctx.globalAlpha = 0.6;
  ctx.fillStyle = hair;
  if (Math.abs(fx) > Math.abs(fy)) { ctx.scale(Math.sign(fx), 1); ctx.fill(shape().side); }
  else ctx.fill(fy > 0 ? shape().down : shape().up);
  ctx.restore();
  if (style === 1) for (let i = -2; i <= 2; i++) ellipse(ctx, i * 4.2, -69.5 + Math.abs(i) * 1.8, 3, 2.8, hair);
  ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(disc);
}

/** A standing or running man; `throwing` = arms over the head (1) or flung forward after the throw (2). */
function figure(ctx: CanvasRenderingContext2D, k: Look, num: number, fx: number, fy: number, run: number, throwing: number) {
  const side = Math.abs(fx) > Math.abs(fy) ? Math.sign(fx) : 0;
  const leg = (hip: number, x: number, y: number) => {
    limb(ctx, k.shirt, 6, 3.5, [hip, -21], [x, y]); // socks
    ellipse(ctx, x + side * 2, y + 2, 5, 3.4, INK);
  };
  if (side) { leg(-2, -2 - run * 7, -4 - Math.abs(run) * 3); leg(3, 3 + run * 7, -3); }
  else { leg(-6, -6, -3 - Math.max(0, run) * 6); leg(6, 6, -3 - Math.max(0, -run) * 6); }
  const throwArms = () => {
    for (const s of [-1, 1]) {
      if (throwing === 2) limb(ctx, k.skin, 4.8, 3.2, [s * 13, -40], [s * 12 + fx * 20, -63 + fy * 13]);
      else limb(ctx, k.skin, 4.8, 3.2, [s * 13, -40], [s * 17, -57], [s * 10, -74]);
    }
  };
  if (!throwing) {
    limb(ctx, k.skin, 4.8, 3.2, [-13, -40], [-17 - Math.abs(run) * 2, -27 - Math.max(0, run) * 7]);
    limb(ctx, k.skin, 4.8, 3.2, [13, -40], [17 + Math.abs(run) * 2, -27 - Math.max(0, -run) * 7]);
  } else if (throwing === 1 || fy <= 0) throwArms(); // behind the shirt and head
  solid(ctx, shape().shorts, k.shorts);
  solid(ctx, shape().shirt, k.shirt);
  ctx.lineWidth = 2.6; ctx.strokeStyle = k.ink; ctx.stroke(shape().collar);
  ctx.font = `800 19px ${XC}`; ctx.textAlign = 'center'; ctx.fillStyle = k.ink;
  ctx.fillText(String(num), 0, -28.5);
  ctx.textAlign = 'start';
  head(ctx, fx, fy, k);
  if (throwing === 2 && fy > 0) throwArms();
}

function player(ctx: CanvasRenderingContext2D, s: State, info: MatchInfo, view: View, p: Player, t: number, i: number) {
  const k = look(info, p, t, i), human = view.humans[t], mine = human && i === s.controlled[t];
  const taker = s.set?.type === 'throw' && s.set.team === t && s.set.idx === i;
  const holds = taker && inHands(s), thrown = taker && !holds && p.cool > 0; // a short follow-through
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(U, U);
  if (mine) { // ring under the controlled player
    ctx.beginPath(); ctx.ellipse(0, 0, 25, 11, 0, 0, Math.PI * 2);
    ctx.globalAlpha = 0.35; ctx.fillStyle = MARK[human - 1]; ctx.fill(); ctx.globalAlpha = 1;
    inked(ctx, MARK[human - 1], 4, 6.5);
  }
  ellipse(ctx, 4, 1, 17, 6.5, 'rgba(4,20,13,0.38)');
  if (p.slide || p.down) lying(ctx, p, k, !!p.slide || !p.fell);
  else {
    // Running: legs swing along, the body bobs a little.
    const speed = Math.min(1, Math.hypot(p.ax, p.ay) / 110), phase = s.frame * 0.3 + i * 1.3 + t * 0.7;
    ctx.translate(0, -Math.abs(Math.sin(phase)) * speed * 1.5);
    figure(ctx, k, p.n + 1, p.fx / 1000, p.fy / 1000, Math.sin(phase) * speed, holds ? 1 : thrown ? 2 : 0);
    if (p.yel) { ctx.fillStyle = SUN; ctx.fillRect(9, -48, 5, 7); ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.strokeRect(9, -48, 5, 7); }
  }
  if (mine) {
    if (holds) ctx.translate(0, -22); // clear of the ball in his hands
    solid(ctx, shape().mark, MARK[human - 1]);
    if (s.hold[t] && s.ownerTeam === t && s.ownerIdx === i) powerBar(ctx, s.hold[t], !inHands(s) && (s.hold[t] >= 9 || !!s.pk));
  }
  ctx.restore();
}

/** How hard the kick will be: white for a pass, red for a shot. */
function powerBar(ctx: CanvasRenderingContext2D, hold: number, shot: boolean) {
  ctx.fillStyle = INK; ctx.fillRect(-23, 14, 46, 10);
  ctx.fillStyle = shot ? RED : WHITE; ctx.fillRect(-21, 16, (42 * Math.min(hold, 40)) / 40, 6);
}

/**
 * A player on the ground, drawn in the facing direction: a slide tackle goes feet
 * first (legs towards the ball, head behind) until they are back up; a fouled player lies head first.
 * Called in U around the player's spot.
 */
function lying(ctx: CanvasRenderingContext2D, p: Player, k: Look, feetFirst: boolean) {
  const len = Math.hypot(p.fx, p.fy) || 1, dx = p.fx / len, dy = p.fy / len;
  // a: along the facing direction, h: height (up the screen), side: across. All in U.
  const at = (a: number, h: number, side = 0): [number, number] => [dx * a - dy * side, dy * a + dx * side - h];
  const headAt = ([x, y]: [number, number], fx: number) => {
    ctx.save(); ctx.translate(x, y + 60); head(ctx, fx, 0, k); ctx.restore();
  };
  const boot = ([x, y]: [number, number]) => ellipse(ctx, x, y, 5, 4, INK);
  if (!feetFirst) { // flat on the ground, head towards where he was running
    const feet = [at(-30, 2, -7), at(-26, 2, 8)];
    feet.forEach((f, n) => { limb(ctx, k.shirt, 6, 3.5, at(-4, 6, n ? 5 : -5), f); boot(f); });
    limb(ctx, k.shorts, 14, 4, at(-6, 6), at(2, 6));
    for (const s of [-1, 1]) limb(ctx, k.skin, 4.8, 3.2, at(14, 8, s * 9), at(26, 2, s * 17));
    limb(ctx, k.shirt, 17, 4, at(3, 8), at(16, 8));
    headAt(at(30, 8), dx < 0 ? -1 : 1);
    return;
  }
  // A slide on the hip: lead leg at the ball, the other bent underneath, body leaning back and raised.
  const hip = at(0, 8), shoulder = at(-17, 15 - Math.abs(dy) * 4), knee = at(12, 7, -6), foot = at(34, 4), under = at(4, 2, -8);
  limb(ctx, k.skin, 4.8, 3.2, shoulder, at(-22, 1, 7)); // hand on the ground
  limb(ctx, k.shirt, 6, 3.5, hip, knee, under);
  boot(under);
  limb(ctx, k.shirt, 6.5, 3.5, hip, foot); // lead leg, studs first
  boot(foot);
  limb(ctx, k.shorts, 12, 4, hip, at(3, 8));
  limb(ctx, k.shirt, 15, 4, hip, shoulder);
  limb(ctx, k.skin, 4.8, 3.2, shoulder, at(-28, 26, -6)); // other arm up for balance
  headAt(at(-23, 26 - Math.abs(dy) * 4), dx < 0 ? -1 : 1);
}

/** The man with the ball at his feet, or null. */
const dribbler = (s: State) => (s.ownerTeam >= 0 && !inHands(s) ? s.teams[s.ownerTeam][s.ownerIdx] : null);

/** A dribbled ball level with his feet or nearer the viewer is drawn over its owner, not under him. */
function ballDepth(s: State) {
  const p = dribbler(s);
  if (inHands(s)) return s.ball.y + 1; // held: over the thrower
  return p && s.ball.y > p.y - M / 8 ? Math.max(s.ball.y, p.y + 1) : s.ball.y;
}

/** Where the ball is drawn (its centre) and how big: the higher it flies, the bigger. */
function ballAt(s: State): [number, number, number] {
  const b = s.ball, r = 0.39 * M * (1 + b.z / (8 * M));
  // Running up the screen his body would hide it: drawn a little out to the side it is on (straight ahead: by the right foot).
  const p = dribbler(s), aside = p && p.fy < 0 ? (p.fx < 0 ? -0.7 : 0.7) * M : 0;
  return [b.x + aside, b.y - b.z - 0.3 * M, r];
}

function ball(ctx: CanvasRenderingContext2D, s: State) {
  const b = s.ball;
  if (!inHands(s)) ellipse(ctx, ballAt(s)[0] + b.z * 0.3, b.y, 0.33 * M, 0.15 * M, 'rgba(4,20,13,0.45)'); // held: the thrower's shadow is enough
  ballBody(ctx, s);
}

let patches: Path2D | null = null;

/** A classic black-and-white ball that turns as it rolls. */
function ballBody(ctx: CanvasRenderingContext2D, s: State) {
  const [x, y, r] = ballAt(s);
  patches ??= new Path2D('M0 -4l3.8 2.8l-1.5 4.4h-4.6l-1.5 -4.4zM-1.5 -9h3l-1.5 2zM8.5 -3l-2 1.5l1.6 2.4zM-8.5 -3l2 1.5l-1.6 2.4zM5 7.5l-2 -2.5l3 -.5zM-5 7.5l2 -2.5l-3 -.5z');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 10.75, r / 10.75); // radius 9.5 plus half the outline
  ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = WHITE; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  ctx.rotate((s.ball.x + s.ball.y) / (2 * r)); // rolling distance → turn
  ctx.fillStyle = INK; ctx.fill(patches);
  ctx.restore();
}

/** A rounded box of the screen layer: fill and, optionally, the dark border of the mock-up. */
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string, border = 0) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color; ctx.fill();
  if (border) { ctx.lineWidth = border; ctx.strokeStyle = INK; ctx.stroke(); }
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, border = 0) {
  box(ctx, x - r, y - r, 2 * r, 2 * r, r, color, border);
}

function text(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, size: number, color = WHITE, maxW?: number, family = XC) {
  ctx.font = `${family === XC ? 800 : 600} ${size}px ${family}`;
  ctx.fillStyle = color; ctx.fillText(str, x, y, maxW);
}

/** A chip with one line of text, its left edge at x (or centred on it). */
function chip(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, size: number, bg: string, color: string, centred = false) {
  ctx.font = `800 ${size}px ${XC}`;
  const w = ctx.measureText(str).width + size, left = centred ? x - w / 2 : x;
  box(ctx, left, y - size * 0.7, w, size * 1.4, 9, bg);
  ctx.textAlign = 'left';
  text(ctx, str, left + size / 2, y + 1, size, color);
  ctx.textAlign = 'center';
}

/** Score and time: a team colour bar at each end, the score on white. Returns its bottom edge. */
function scoreboard(ctx: CanvasRenderingContext2D, s: State, info: MatchInfo): number {
  const x = inset.left + 12, y = inset.top + 16, h = 34, mid = y + h / 2 + 1;
  const clock = s.period === 4 && s.so ? `${t('k.')} ${s.so.goals[0]}:${s.so.goals[1]}` : `${minute(s)}'`;
  ctx.font = `800 27px ${XC}`;
  const cell = (str: string, pad: number) => ({ str, w: Math.min(ctx.measureText(str).width, 60) + 2 * pad });
  const [a, score, b, time] = [cell(info.shorts[0], 8), cell(`${s.score[0]} : ${s.score[1]}`, 10), cell(info.shorts[1], 8), cell(clock, 9)];
  const w = a.w + score.w + b.w + time.w + 20;
  box(ctx, x - 3, y - 3, w + 6, h + 6, 10, INK);
  ctx.textAlign = 'center';
  let left = x;
  const bar = (color: string) => { ctx.fillStyle = color; ctx.fillRect(left, y, 10, h); left += 10; };
  const write = (c: { str: string; w: number }, color: string) => { text(ctx, c.str, left + c.w / 2, mid, 27, color, 60); left += c.w; };
  bar(info.kits[0].shirt);
  write(a, WHITE);
  ctx.fillStyle = WHITE; ctx.fillRect(left, y, score.w, h);
  write(score, INK);
  write(b, WHITE);
  bar(info.kits[1].shirt);
  write(time, SUN);
  return y + h + 3;
}

function pauseButton(ctx: CanvasRenderingContext2D) {
  const [x, y] = place(PAUSE_BTN), r = PAUSE_BTN.r;
  box(ctx, x - r + 1.5, y - r + 1.5, 2 * r - 3, 2 * r - 3, 16, WHITE, 3);
  ctx.fillStyle = INK;
  ctx.fillRect(x - 8, y - 10, 6, 20);
  ctx.fillRect(x + 2, y - 10, 6, 20);
}

/** Voice chat button: a microphone (struck through when muted) and a dot for the connection. */
function mic(ctx: CanvasRenderingContext2D, v: { muted: boolean; state: string }) {
  const [x, y] = place(MIC_BTN), r = MIC_BTN.r;
  disc(ctx, x, y, r, v.muted ? '#7f1d1d' : WHITE, 3);
  const color = v.muted ? WHITE : INK;
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = r * 0.1; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.roundRect(x - r * 0.18, y - r * 0.55, r * 0.36, r * 0.65, r * 0.18); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y - r * 0.05, r * 0.33, 0, Math.PI); ctx.stroke();
  line(ctx, x, y + r * 0.28, x, y + r * 0.48);
  if (v.muted) { ctx.strokeStyle = '#f87171'; ctx.lineWidth = r * 0.14; line(ctx, x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5); }
  ctx.lineCap = 'butt';
  disc(ctx, x + r * 0.7, y - r * 0.7, r * 0.22, v.state === 'connected' ? '#4ade80' : v.state === 'failed' ? '#f87171' : SUN, 2);
}

/** The screen layer: scoreboard and buttons, and at most one short label under the scoreboard. */
function hud(ctx: CanvasRenderingContext2D, s: State, info: MatchInfo, cw: number, ch: number, view: View) {
  ctx.textBaseline = 'middle';
  const left = inset.left + 12, below = scoreboard(ctx, s, info) + 25, bottom = ch - inset.bottom - 16;
  if (!view.live) pauseButton(ctx); // spectators cannot pause
  if (view.voice) mic(ctx, view.voice);
  ctx.textAlign = 'center';
  if (view.replay) {
    chip(ctx, t('POWTÓRKA'), left, below, 22, RED, WHITE);
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    for (const [str, y, size] of [[view.replay, bottom - 22, 17], [t('dotknij, aby pominąć'), bottom, 15]] as const) {
      ctx.font = `600 ${size}px ${SC}`; ctx.strokeText(str, cw / 2, y, cw - 24);
      text(ctx, str, cw / 2, y, size, WHITE, cw - 24, SC);
    }
    return;
  }
  if (view.overlay) {
    ctx.fillStyle = 'rgba(11,31,23,0.7)'; ctx.fillRect(0, 0, cw, ch);
    text(ctx, view.overlay, cw / 2, ch * 0.45, 30, WHITE, cw - 32);
    text(ctx, t('Dotknij, aby wrócić do menu'), cw / 2, ch * 0.55, 17, SUN, cw - 32, SC);
    return;
  }
  if (view.live) chip(ctx, `● ${view.live}`, cw / 2, bottom - 8, 18, RED, WHITE, true); // fan zone
  eventLabel(ctx, s, cw, ch, left, below);
  if (s.phase === 'half') stats(ctx, s, info, cw, ch);
}

/** Events worth a word: the others (miss, save, throw, corner, goal kick) are plain to see. */
const LABELLED = ['foul', 'penalty', 'yellow', 'red', 'offside', 'sub', 'et', 'shootout', 'half', 'end'];

/** For 1.5 s after an event: one word under the scoreboard, or a big "GOL!" high on the screen. */
function eventLabel(ctx: CanvasRenderingContext2D, s: State, cw: number, ch: number, left: number, below: number) {
  if (!s.event || s.frame - s.eventFrame >= 90) return;
  if (s.event === 'goal') {
    const size = Math.min(cw, ch) * 0.2, y = Math.max(ch * 0.2, below + size * 0.4);
    ctx.font = `800 ${size}px ${XC}`;
    ctx.lineJoin = 'round'; ctx.lineWidth = size / 7; ctx.strokeStyle = INK; ctx.strokeText(t(EVENT_TEXT.goal), cw / 2, y);
    text(ctx, t(EVENT_TEXT.goal), cw / 2, y, size, SUN);
  } else if (LABELLED.includes(s.event)) {
    chip(ctx, t(EVENT_TEXT[s.event]).replace(/\s*!|¡/g, ''), left, below, 24, s.event === 'red' ? RED : SUN, s.event === 'red' ? WHITE : INK);
  }
}

/** Half-time panel drawn over the pitch. */
function stats(ctx: CanvasRenderingContext2D, s: State, info: MatchInfo, cw: number, ch: number) {
  const rows = statRows(s), rh = 26, w = Math.min(cw - 24, 340), h = rh * rows.length + 62;
  const x = (cw - w) / 2, y = Math.max(inset.top + 92, (ch - h) / 2);
  box(ctx, x, y, w, h, 14, 'rgba(11,31,23,0.92)', 3);
  text(ctx, `${info.shorts[0]}   ${s.score[0]} : ${s.score[1]}   ${info.shorts[1]}`, cw / 2, y + 26, 30, SUN, w - 24);
  rows.forEach(([label, a, b], i) => {
    const row = y + 62 + rh * i;
    ctx.textAlign = 'center'; text(ctx, label, cw / 2, row, 15, '#cfe3d8', w - 130, SC);
    ctx.textAlign = 'left'; text(ctx, String(a), x + 18, row, 21);
    ctx.textAlign = 'right'; text(ctx, String(b), x + w - 18, row, 21);
  });
  ctx.textAlign = 'center';
}

export function statRows(s: State): [string, string | number, string | number][] {
  const st = s.stats, total = st.poss[0] + st.poss[1] || 1;
  return [
    [t('Posiadanie'), `${Math.round((st.poss[0] * 100) / total)}%`, `${Math.round((st.poss[1] * 100) / total)}%`],
    [t('Strzały'), st.shots[0], st.shots[1]],
    [t('Celne'), st.onTarget[0], st.onTarget[1]],
    [t('Rożne'), st.corners[0], st.corners[1]],
    [t('Faule'), st.fouls[0], st.fouls[1]],
    [t('Spalone'), st.offsides?.[0] ?? 0, st.offsides?.[1] ?? 0],
    [t('Kartki ż./cz.'), `${st.yellow[0]}/${st.red[0]}`, `${st.yellow[1]}/${st.red[1]}`],
  ];
}

// Icons of the mock-up in a 44 × 42 box: an arrow for a pass, a goal with the ball for a shot.
const ICONS = { pass: 'M7 33L31 15M19 13h13v13', shot: 'M4 34V8h36v26' };

/** A round, slightly see-through button with its icon; pressed it turns solid and shrinks a little. */
function actionButton(ctx: CanvasRenderingContext2D, kind: keyof typeof ICONS, b: typeof SHOT_BTN, on: boolean) {
  const [x, y] = place(b), r = on ? b.r * 0.94 : b.r, size = r / 44;
  ctx.globalAlpha = on ? 1 : 0.8;
  disc(ctx, x, y, r - 2, kind === 'shot' ? (on ? '#ffb000' : SUN) : on ? SUN : WHITE, 4);
  ctx.save();
  ctx.translate(x - 22 * size, y - 21 * size);
  ctx.scale(size, size);
  ctx.strokeStyle = INK; ctx.lineWidth = 5.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(ICONS[kind]));
  if (kind === 'shot') disc(ctx, 22, 25, 7.5, INK);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** The stick under the thumb; while nobody holds it, a faint hint where it can be. */
function touchControls(ctx: CanvasRenderingContext2D, c: Controls, ch: number) {
  const s = c.stick ?? { ox: inset.left + 88, oy: ch - inset.bottom - 138, x: inset.left + 88, y: ch - inset.bottom - 138 };
  ctx.globalAlpha = c.stick ? 1 : 0.35;
  disc(ctx, s.ox, s.oy, STICK_R + 4, 'rgba(4,20,13,0.16)');
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  disc(ctx, s.x, s.y, 28, '#c9d6ce', 4);
  ellipse(ctx, s.x, s.y - 3, 25, 23, WHITE);
  ctx.globalAlpha = 1;
  actionButton(ctx, 'shot', SHOT_BTN, c.shots.size > 0);
  actionButton(ctx, 'pass', PASS_BTN, c.passes.size > 0);
}
