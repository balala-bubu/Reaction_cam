// 把原始骨架模型（ironman_mua3.glb）的手指權重，烘進分件版的 LHand／RHand（JOINTS_0、WEIGHTS_0）。
// 只有重做 ArmorVisor-lite.glb 之後才要再跑一次：
//   npm i --no-save @gltf-transform/core @gltf-transform/extensions && node scripts/armor-hand-skin.mjs
// 關節編號：0＝手掌，1～15＝拇指／食指／中指／無名指／小指各三節（順序同 src/preview/armor-hands.js）。
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const dir = new URL('../assets/armor/', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const lite = await io.read(dir + 'ArmorVisor-lite.glb'), rig = await io.read(dir + 'ironman_mua3.glb');
const CHAINS = { L: [99, 107, 117, 101, 109, 119, 103, 111, 121, 113, 123, 127, 115, 125, 129], R: [100, 108, 118, 102, 110, 120, 104, 112, 122, 114, 124, 128, 116, 126, 130] };
const joints = rig.getRoot().listSkins()[0].listJoints().map((n) => Number(/^bone_(\d+)_/.exec(n.getName())?.[1]));
const source = [];
for (const node of rig.getRoot().listNodes()) for (const p of node.getMesh()?.listPrimitives() || []) {
  const P = p.getAttribute('POSITION'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0');
  for (let i = 0; i < P.getCount(); i++) {
    const q = P.getElement(i, []).map((v) => v / 100);
    if (Math.abs(q[0]) > 0.5 && q[1] > 0.85 && q[1] < 1.2) source.push({ q, j: J.getElement(i, []).map((k) => joints[k]), w: W.getElement(i, []) });
  }
}
for (const side of ['L', 'R']) {
  const node = lite.getRoot().listNodes().find((n) => n.getName() === side + 'Hand'), m = node.getWorldMatrix();
  let worst = 0, count = 0;
  for (const prim of node.getMesh().listPrimitives()) {
    const P = prim.getAttribute('POSITION'), n = P.getCount(), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const v = P.getElement(i, []), p = [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
      let best, d = Infinity;
      for (const s of source) { const e = (s.q[0] - p[0]) ** 2 + (s.q[1] - p[1]) ** 2 + (s.q[2] - p[2]) ** 2; if (e < d) { d = e; best = s; } }
      worst = Math.max(worst, Math.sqrt(d)); count++;
      const sum = new Map();
      best.j.forEach((b, k) => { const id = CHAINS[side].indexOf(b) + 1; sum.set(id, (sum.get(id) || 0) + best.w[k]); });
      const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), total = top.reduce((a, x) => a + x[1], 0) || 1;
      const u = top.map(([, w]) => Math.round((w / total) * 255));
      u[0] += 255 - u.reduce((a, b) => a + b, 0); // 四捨五入的誤差補給最大的那個（補給最小的會變負數，頂點會飛走）
      top.forEach(([id], k) => { J[i * 4 + k] = id; W[i * 4 + k] = u[k]; });
    }
    const buf = lite.getRoot().listBuffers()[0];
    prim.setAttribute('JOINTS_0', lite.createAccessor().setType('VEC4').setArray(J).setBuffer(buf));
    prim.setAttribute('WEIGHTS_0', lite.createAccessor().setType('VEC4').setArray(W).setNormalized(true).setBuffer(buf));
  }
  console.log(side + 'Hand', count, '個頂點，最遠對應距離', worst.toFixed(5));
}
await io.write(dir + 'ArmorVisor-lite.glb', lite);
