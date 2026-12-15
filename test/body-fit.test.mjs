import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, bodyFit } from '../src/preview/body-fit.js';
// 真人比例：肩寬 w、肩到胯 1.42w；turn＝側身角度；k＝遠近
const person = (w, turn = 0, hips = true) => {
  const d = w * Math.cos(turn) / 2, dz = w * Math.sin(turn);
  return { left: { x: d, y: 0 }, right: { x: -d, y: 0 }, dz, face: w * .4, ...(hips ? { hipL: { x: d * .6, y: -1.42 * w }, hipR: { x: -d * .6, y: -1.42 * w } } : {}) };
};
test('離遠時跟身體等比例，不會多縮', () => {
  for (const w of [230, 120, 60, 30]) assert.ok(Math.abs(measure(person(w)).U / w - measure(person(230)).U / 230) < 1e-6);
});
test('側身不會縮小，只會轉', () => {
  for (const hips of [true, false]) for (const turn of [.4, .8, 1]) {
    const a = measure(person(120, 0, hips)), b = measure(person(120, turn, hips));
    assert.ok(b.U / a.U > .85, `${hips} ${turn} ${b.U / a.U}`);
    assert.ok(b.yaw > 0);
  }
});
test('軀幹剛好從肩線到胯', () => assert.ok(Math.abs(measure(person(120)).tall * .56 - 1.42 * 120) < 1e-6));
test('身體歪一邊，軀幹跟著歪的方向', () => {
  const p = person(120); p.hipL.x += 60; p.hipR.x += 60; // 胯在右邊、肩在左邊＝往左倒（逆時針為正）
  assert.ok(measure(p).roll > .15);
});
test('肩膀偵測突然變窄一格，大小幾乎不動', () => {
  const f = bodyFit(); f.update(person(120), 33); const u = f.value.U;
  const bad = person(120, 0, false); bad.left.x *= .4; bad.right.x *= .4;
  assert.ok(f.update(bad, 33).U / u > .85);
});
