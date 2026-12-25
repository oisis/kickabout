import test from 'node:test';
import assert from 'node:assert/strict';
import { Controls, KickShaper, PASS, SHOT, PASS_BTN, SHOT_BTN } from '../src/input.ts';
import { KICK } from '../src/sim.ts';

/** Feeds raw button states frame by frame and returns how many frames KICK was held in one press. */
function kickFrames(frames: number[]): number[] {
  const k = new KickShaper();
  return [...frames, ...Array(20).fill(0)].map((raw) => (k.shape(raw) & KICK ? 1 : 0));
}
const held = (f: number[]) => f.reduce((a, b) => a + b, 0);

test('PASS sends a short pulse however long it is held; SHOT holds long enough to shoot', () => {
  assert.equal(held(kickFrames([PASS])), 3);
  assert.equal(held(kickFrames(Array(30).fill(PASS))), 3); // still a pass
  assert.equal(held(kickFrames([SHOT])), 10); // a tap still shoots (simulation: 9+ frames)
  assert.equal(held(kickFrames(Array(25).fill(SHOT))), 25); // longer = harder
  const f = kickFrames([SHOT, SHOT, 0, 0, PASS]);
  assert.ok(f.slice(0, 10).every((x) => x === 1), 'the shot completes before anything else');
});

test('on every phone width a touch anywhere on PASS or SHOT presses that button, and the left side is the stick', () => {
  const on: Record<string, (e: object) => void> = {};
  const el = { addEventListener: (type: string, f: (e: object) => void) => { on[type] = f; }, setPointerCapture: () => {} };
  for (const [innerWidth, innerHeight] of [[320, 568], [360, 800], [390, 844], [412, 915], [430, 932], [844, 390]]) {
    Object.assign(globalThis, { addEventListener: () => {}, innerWidth, innerHeight });
    const c = new Controls(el as unknown as HTMLElement);
    const touch = (clientX: number, clientY: number) => {
      on.pointerdown({ pointerType: 'touch', pointerId: 1, clientX, clientY });
      const got = c.passes.size ? 'pass' : c.shots.size ? 'shot' : c.stick ? 'stick' : 'none';
      on.pointerup({ pointerId: 1 });
      return got;
    };
    for (const [name, b] of [['pass', PASS_BTN], ['shot', SHOT_BTN]] as const) {
      for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const at = `${innerWidth} px: ${name} ${dx},${dy}`;
        assert.equal(touch(innerWidth + b.x + dx * (b.r - 2), innerHeight + b.y + dy * (b.r - 2)), name, at);
      }
    }
    assert.equal(touch(60, innerHeight * 0.6), 'stick', `${innerWidth} px`);
  }
});
