// Computer opponent: produces the same input word a human would (controls plus
// commands), so a remote player can replace it without touching the simulation.
// Pure: reads state only; randomness comes from a hash of the frame number.
import { type State, type Player, type Skills, W, H, M, KICK, GOAL_HALF, BOX_DEPTH, BOX_HALF, CMD_SUB, atk, ownGoalY, isqrt, vecBits, minute, cmd, lineOf, restartWaits, restartAim, offsideMen, stoppage, noMoreSubs, subAllowed, DOGSO_DEPTH, DOGSO_COVER } from './sim.ts';

function hash(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

const near = (p: Player, x: number, y: number, r: number) => (p.x - x) ** 2 + (p.y - y) ** 2 < r * r;

function freeMateAhead(s: State, t: number, me: Player, min: number): Player | null {
  const a = atk(s, t), opp = s.teams[1 - t], off = offsideMen(s, t);
  let best: Player | null = null, bestAdv = min * M;
  for (const [i, q] of s.teams[t].entries()) {
    if (q === me || q.off || off & (1 << i)) continue;
    const dx = q.x - me.x, dy = q.y - me.y, d = isqrt(dx * dx + dy * dy);
    const adv = dy * a; // how far up the pitch the mate is
    if (d < 6 * M || d > 35 * M || adv <= bestAdv || opp.some((o) => !o.off && near(o, q.x, q.y, 4 * M))) continue;
    best = q; bestAdv = adv;
  }
  return best;
}

const ability = (p: Skills) => p.pa + p.sh + p.he + p.ta + p.co + p.sp;

/**
 * Two changes from minute 60, two more from 75, one kept back: like for like by line, the one that gains
 * most (or loses least), never taking off a substitute. One a frame, so a stoppage's changes share a window.
 */
function substitution(s: State, t: number): number {
  const m = minute(s);
  if (m < 60 || s.subsLeft[t] <= (m < 75 ? 3 : 1) || !stoppage(s) || noMoreSubs(s) || !subAllowed(s, t)) return 0;
  const shape = s.tactics[t][s.tactic[t]];
  let best = 0, gain = -Infinity;
  s.teams[t].forEach((p, i) => {
    if (!i || p.off || p.subbed) return;
    for (const n of s.bench[t]) {
      const q = s.squads[t][n], g = ability(q) - ability(p);
      if (q.pos === lineOf(shape[i], i) && g > gain) { gain = g; best = cmd(CMD_SUB, i, n); }
    }
  });
  return best;
}

/** Aftertouch on our own shot: bend a ball heading wide of the posts back towards goal. */
function bendShot(s: State, t: number): number {
  const b = s.ball, gy = atk(s, t) === -1 ? 0 : H;
  if (!b.vy || (gy - b.y) * b.vy <= 0) return -1; // not flying at the goal we attack
  const cross = b.x + Math.trunc(((gy - b.y) * b.vx) / b.vy);
  const off = cross - W / 2;
  return Math.abs(off) > Math.trunc((GOAL_HALF * 8) / 10) ? vecBits(-off, 0, 0) : 0;
}

/** A kick-off or restart (penalties aside): aim, then a short press to pass or a longer one to shoot. */
function takeRestart(s: State, t: number): number {
  const r = s.set!;
  if (r.team !== t || !r.idx) return 0; // wait for the kick; a keeper releases by himself
  const me = s.teams[t][r.idx], gy = atk(s, t) === -1 ? 0 : H;
  let dx = W / 2 - me.x, dy = gy - me.y, hold = 14;
  if (r.type !== 'free' || r.indirect || isqrt(dx * dx + dy * dy) >= 26 * M) {
    // A corner goes to the man nearest the goal, any other restart to the nearest one.
    [dx, dy] = restartAim(s, t, me, r.type === 'corner' ? W / 2 : me.x, r.type === 'corner' ? gy : me.y);
    hold = 3;
  }
  const dir = vecBits(dx, dy, 0);
  if (r.wait < 20) return dir;
  return s.hold[t] < hold ? dir | KICK : 0; // releasing with no direction keeps the facing
}

/**
 * How well the computer uses its stick; the simulation is the same at every level. `rest`: lets go of the stick
 * every third tick on the run, so it starts and turns slowly; `hold`: ticks a shot is held (power); `bend`: uses
 * aftertouch; `ahead`: passes only to a man at least this far up the pitch.
 * The server replays prize matches at normal: changing that row needs a new SIM_VERSION.
 */
const LEVELS = [
  { rest: true, hold: 10, bend: false, ahead: -8 }, // easy
  { rest: false, hold: 13, bend: true, ahead: -8 }, // normal
  { rest: false, hold: 13, bend: true, ahead: 5 }, // hard
];
export const NORMAL = 1;

/** `subs: false` when someone else makes the team's changes (career coach). */
export function cpuInput(s: State, t: number, subs = true, level = NORMAL): number {
  const L = LEVELS[level] ?? LEVELS[NORMAL];
  const sub = subs ? substitution(s, t) : 0;
  if (sub || s.phase !== 'play') return sub;
  if (restartWaits(s) && s.set!.type !== 'penalty') return takeRestart(s, t);
  if (s.after && s.after.team === t && s.after.ticks > 0 && s.ownerTeam < 0) {
    const bend = bendShot(s, t);
    if (bend >= 0) return L.bend ? bend : 0; // running after the ball would bend it too
  }
  const me = s.teams[t][s.controlled[t]], b = s.ball, a = atk(s, t);
  const held = s.prevInput[t] & KICK;
  // A kick being charged keeps the roll it was started with, or it would turn into another kick.
  const r = hash((s.frame - (held ? s.hold[t] : 0)) * 2 + t) % 1000;
  const rest = L.rest && s.frame % 3 === 0;
  const gy = a === -1 ? 0 : H; // goal we attack
  const gdx = W / 2 - me.x, gdy = gy - me.y, gd = isqrt(gdx * gdx + gdy * gdy);

  if (s.ownerTeam === t && s.ownerIdx === s.controlled[t]) {
    if (s.pk && !s.pk.kicked) {
      // Penalty: pick a corner per attempt, hold for a low shot firm enough to reach the goal on mud.
      const side = (hash((s.pk.team + 1) * 977 + s.score[0] * 31 + s.score[1] + (s.so ? s.so.taken[t] * 13 : 0)) % 3) - 1;
      const dir = vecBits(side * 6 * M, gdy, 0);
      return s.hold[t] < 18 ? dir | KICK : dir;
    }
    const wide = Math.abs(gdx), deep = Math.abs(gdy);
    // Shots from in front of goal; from the wing near the goal line the ball is crossed into the area.
    const shoot = (gd < 18 * M && wide < deep + 6 * M) || (gd < 30 * M && wide < 14 * M && r < 10);
    const cross = !shoot && wide > 13 * M && deep < 20 * M;
    const aim = cross ? vecBits(gdx, gdy - a * 9 * M, 0) : vecBits(gdx, gdy, 0);
    // Releasing with no direction keeps the facing chosen on the press tick.
    if (held) return (shoot && s.hold[t] < L.hold) || (cross && r < 150 && s.hold[t] < 20) ? aim | KICK : 0;
    if (shoot || (cross && r < 150)) return aim | KICK;
    let close = 0, threat: Player | null = null;
    for (const o of s.teams[1 - t]) {
      if (o.off || !near(o, me.x, me.y, 7 * M) || (o.y - me.y) * a <= -M) continue;
      close++;
      if (!threat && near(o, me.x, me.y, 6 * M)) threat = o;
    }
    if (threat || close > 1 || r < 40) {
      const q = freeMateAhead(s, t, me, L.ahead);
      if (q) return vecBits(q.x - me.x, q.y - me.y, 0) | KICK;
    }
    if (rest) return 0;
    if (threat) {
      const awayRight = me.x < 8 * M || (me.x < W - 8 * M && me.x > threat.x); // never sidestep over a touchline
      return vecBits((awayRight ? 10 : -10) * M, a * 10 * M, 0);
    }
    return vecBits(gdx, gdy, 0);
  }

  if (held || s.ownerTeam === t || s.pk) return 0;
  let bits = rest ? 0 : vecBits(b.x + b.vx * 6 - me.x, b.y + b.vy * 6 - me.y, 200);
  const og = ownGoalY(s, t);
  const inOwnBox = Math.abs(b.y - og) < BOX_DEPTH && Math.abs(b.x - W / 2) < BOX_HALF;
  // No slide with another of theirs in the way: taking him down is a foul.
  const inWay = () => s.teams[1 - t].some((o, i) => i !== s.ownerIdx && !o.off && !o.down && near(o, (me.x + b.x) / 2, (me.y + b.y) / 2, 1500));
  // Nor at the last man's chance: bringing him down with nobody behind is a sending-off.
  const covered = () => Math.abs(b.y - og) >= DOGSO_DEPTH || s.teams[t].some((q, i) => i > 0 && q !== me && !q.off && !q.down && (q.y - b.y) * a < 0 && Math.abs(q.x - b.x) < DOGSO_COVER);
  if (s.ownerTeam === 1 - t && (s.ownerIdx > 0 || s.noHands) && near(me, b.x, b.y, 2250) && r < (inOwnBox ? 6 : 22) && !inWay() && covered()) bits |= KICK;
  return bits;
}
