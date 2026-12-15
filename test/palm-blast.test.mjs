import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { palmBlast, CHARGE, FIRE, REST } from '../src/preview/palm-blast.js';
import { handMatrices } from '../src/preview/armor-hands.js';
import { armorControls } from '../src/preview/armor-controls.js';

const palm = { side: 1, x: 10, y: 10, r: 5, dx: 0, dy: 0 };
function run(gun, from, to, palms, blocked) { const out = []; for (let t = from; t <= to; t += 50) out.push(...gun(palms, t, blocked).events.map((e) => e.type)); return out; }

test('張開手掌停住才發射，一直張著會連發', () => {
  const gun = palmBlast();
  assert.deepEqual(run(gun, 0, CHARGE - 100, [palm]), ['charge']);
  assert.deepEqual(run(gun, CHARGE - 50, CHARGE + 100, [palm]), ['fire']);
  assert.deepEqual(run(gun, CHARGE + 150, CHARGE * 2 + FIRE + REST + 300, [palm]), ['charge', 'fire']);
});
test('漏一格不取消、放下就取消、敲太陽穴時不集氣', () => {
  const gun = palmBlast();
  run(gun, 0, 300, [palm]);
  assert.deepEqual(run(gun, 350, 450, []), []);
  assert.deepEqual(run(gun, 500, 800, []), ['cancel']);
  assert.deepEqual(run(palmBlast(), 0, 2000, [palm], true), []);
});
test('左右標籤標反時以身體手腕為準，手背不會發光', () => {
  const pts = new Float32Array(63), pose = new Float32Array(132);
  const set = (i, x, y) => pts.set([x / 1000, y / 1000, 0], i * 3);
  set(0, 320, 440); set(5, 280, 340); set(17, 360, 340); set(9, 320, 340); // 右手手背
  for (const i of [8, 12, 16, 20]) { set(i - 2, 320, 310); set(i, 320, 250); }
  pose.set([.32, .44, 0, 1], 16 * 4);
  const f = { hands: [{ pts, side: 'Right' }], pose: { pts: pose } };
  assert.equal(armorControls()(f, 1000, 1000, 0).palms.length, 0);
});
test('手部骨架：手腕對準、指尖朝向跟著真的手', () => {
  for (const side of [1, -1]) {
    const p = Array.from({ length: 21 }, () => new Vector3());
    [[1, .3, .2], [5, .3, 1], [9, 0, 1], [13, -.2, .95], [17, -.4, .85]].forEach(([b, x, y]) => { for (let k = 0; k < 4; k++) p[b + k].set(-side * x * 100, (y + k * .3) * 100, k === 0 ? 0 : 1); });
    const m = handMatrices(side, p);
    assert.equal(m.length, 16);
    assert.ok(new Vector3(.601 * side, 1.106, -.049).applyMatrix4(m[0]).distanceTo(p[0]) < 1e-3);
    const a = new Vector3(.715 * side, 1.061, -.041).applyMatrix4(m[7]), b = new Vector3(.782 * side, .98, -.054).applyMatrix4(m[9]);
    assert.ok(b.sub(a).normalize().y > .99);
    assert.ok(m.every((x) => x.determinant() > 0 && x.elements.every(Number.isFinite)));
  }
});
test('出貨模型的兩隻手都有骨架權重，而且每個頂點加起來是 255', () => {
  const d = readFileSync(new URL('../assets/armor/ArmorVisor-lite.glb', import.meta.url)), l = d.readUInt32LE(12);
  const j = JSON.parse(d.subarray(20, 20 + l)), bin = 28 + l;
  for (const n of ['LHand', 'RHand']) for (const p of j.meshes[j.nodes.find((x) => x.name === n).mesh].primitives) {
    const a = j.accessors[p.attributes.WEIGHTS_0], v = j.bufferViews[a.bufferView], s = v.byteStride || 4;
    for (let i = 0; i < a.count; i++) { const o = bin + (v.byteOffset || 0) + (a.byteOffset || 0) + i * s; assert.equal(d[o] + d[o + 1] + d[o + 2] + d[o + 3], 255); }
  }
});
