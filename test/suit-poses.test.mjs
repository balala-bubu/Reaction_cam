import test from 'node:test';
import assert from 'node:assert/strict';
import { suitPoses, holdGesture } from '../src/preview/suit-poses.js';
import { advanceFlight, HOLD, duration } from '../src/preview/flight.js';
// 肩寬 200px，左肩在右邊（畫面座標）；arm(drop, wide, straight)
function pose(drop, wide, straight = true) {
  const p = new Float32Array(132), set = (i, x, y) => p.set([x / 1000, y / 1000, 0, 1], i * 4);
  set(11, 600, 300); set(12, 400, 300);
  for (const [s, e, r, sx, out] of [[11, 13, 15, 600, 1], [12, 14, 16, 400, -1]]) {
    const rx = sx + out * wide * 200, ry = 300 + drop * 200;
    set(e, (sx + rx) / 2 + (straight ? 0 : out * 60), (300 + ry) / 2 + (straight ? 0 : 50)); set(r, rx, ry);
  }
  return suitPoses({ pose: { pts: p } }, 1000, 1000);
}
test('起飛：手打直往下微張才算，平常垂手彎著不算', () => {
  assert.ok(pose(1.5, .25).flight > .8);
  assert.ok(pose(1.5, .25, false).flight < .3);
  assert.ok(pose(.4, .3).flight === 0);
});
test('胸口砲：兩手往兩側張開', () => {
  assert.ok(pose(.2, .9, false).chest > .8);
  assert.ok(pose(1.5, .25).chest === 0);
  assert.ok(pose(.2, .1).chest === 0);
});
test('要停住才觸發、放開才能再一次', () => {
  const g = holdGesture(700); let n = 0;
  for (let t = 0; t <= 2000; t += 50) if (g(1, t)) n++;
  assert.equal(n, 1);
  for (let t = 2050; t <= 2500; t += 50) g(0, t);
  for (let t = 2550; t <= 3400; t += 50) if (g(1, t)) n++;
  assert.equal(n, 2);
});
test('飛走後停在畫面外，召回才降落', () => {
  let t = 0; for (let i = 0; i < 200; i++) t = advanceFlight(t, 33, false);
  assert.equal(t, HOLD);
  for (let i = 0; i < 200; i++) t = advanceFlight(t, 33, true);
  assert.equal(t, duration);
});
