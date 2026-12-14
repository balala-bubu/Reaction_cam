import { test } from 'node:test';
import assert from 'node:assert/strict';
import { track, handPose } from '../src/effects/mjolnir.js';

// 1280×720，掌長約 86px。固定雜訊序列讓不同版本能重播同樣的輸入。
function sample(x, n = 0, closed = true) {
  const p = new Float32Array(63);
  p.set([x, 0.6, 0]);
  for (let j = 0; j < 5; j++) {
    for (let k = 0; k < 4; k++) {
      const i = 1 + 4 * j + k;
      const y = closed && k === 3 ? 0.54 : 0.48 - k * 0.03;
      p.set([x + (j - 2.5) * 0.021, y, 0], 3 * i);
    }
  }
  if (n) for (let i = 0; i < p.length; i++) {
    p[i] += Math.sin(i * 3.7 + n * 1.9) * (i % 3 === 2 ? 0.005 : 0.003) + 0.002 * Math.sin(n * 2.3);
  }
  return p;
}
const pose = (s, t) => handPose(s, 1280, 720, t, 1 / 30, {});
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((v, x, i) => v + x * b[i], 0)))) * 180 / Math.PI;

test('靜止手掌的握點、角度與大小維持穩定', () => {
  const s = {};
  const rows = [];
  for (let i = 0; i < 150; i++) {
    track(s, sample(0.5, i), i * 33);
    const h = pose(s, i * 33);
    if (i > 30) rows.push(h);
  }
  const delta = rows.slice(1).map((h, i) => [Math.hypot(...h.grip.map((x, j) => x - rows[i].grip[j])), angle(h.q, rows[i].q), Math.abs(h.s / rows[i].s - 1)]);
  const rms = [0,1,2].map(j => Math.sqrt(delta.reduce((sum, d) => sum + d[j] ** 2, 0) / delta.length));
  console.log('RMS [px, deg, ratio]', rms);
  assert.ok(rms[0] < 1 && rms[1] < 1 && rms[2] < 0.01);
});

test('等速移動、停止與短暫遮擋', () => {
  const s = {};
  for (let i = 0; i <= 20; i++) {
    track(s, sample(0.3 + i * 0.01), i * 33);
    const h = pose(s, i * 33);
    if (i >= 5) assert.ok(Math.abs(h.grip[0] - (0.3 + i * 0.01) * 1280) < 16);
  }
  track(s, sample(0.5), 693);
  const stop = pose(s, 693);
  assert.ok(Math.abs(stop.grip[0] - 640) < 10);
  assert.deepEqual(pose(s, 980).grip, pose(s, 1150).grip);
});

test('重複資料、單幀跳點與無效座標不改變握點', () => {
  const s = {};
  track(s, sample(0.5), 0);
  const start = pose(s, 0);
  track(s, sample(0.85), 33, 0);
  track(s, sample(0.85), 66, 33);
  track(s, new Float32Array(63).fill(NaN), 80, 66);
  assert.deepEqual(pose(s, 80).grip, start.grip);
  track(s, sample(0.5), 100);
  assert.deepEqual(pose(s, 100).grip, start.grip);
});

test('張手轉握拳時握點漸進移動', () => {
  const s = {};
  let prev;
  for (let i = 0; i < 25; i++) {
    track(s, sample(0.5, 0, i >= 5), i * 33);
    const h = pose(s, i * 33);
    if (prev) assert.ok(Math.abs(h.grip[1] - prev.grip[1]) < 13);
    prev = h;
  }
  assert.equal(prev.fist, true);
});

test('快速橫移後急停不持續外推，重新取得資料不沿用舊速度', () => {
  const s = {};
  for (let i = 0; i <= 10; i++) {
    track(s, sample(0.2 + i * 0.05), i * 33);
    const h = pose(s, i * 33);
    assert.ok(Math.abs(h.grip[0] - (0.2 + i * 0.05) * 1280) < 34);
  }
  for (let i = 11; i <= 15; i++) {
    track(s, sample(0.7), i * 33);
    pose(s, i * 33);
  }
  assert.ok(Math.abs(s.grip[0] - 896) < 3);
  track(s, sample(0.7), 900);
  assert.deepEqual(s.tr.vel, [0, 0]);
});
