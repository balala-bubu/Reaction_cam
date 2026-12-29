// 0.11.0 新手勢的判斷測試（合成關鍵點）：比 O、比 X、敲頭、十字印
// 用法：node test/new-gestures.test.mjs
import armsCircle from '../src/detectors/arms-circle.js';
import armsCross from '../src/detectors/arms-cross.js';
import headBonk from '../src/detectors/head-bonk.js';
import crossSign from '../src/detectors/cross-sign.js';

let fail = 0;
const check = (name, v, expect) => {
  const ok = expect === 'high' ? v >= 0.8 : v < 0.3;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(22)} ${v.toFixed(2)}（應該${expect === 'high' ? '高' : '低'}）`);
};

// 身體：11 左肩（畫面右邊，沒翻）、12 右肩
function pose(pts) {
  const P = new Float32Array(33 * 4);
  const base = { 0: [0.5, 0.45], 7: [0.56, 0.42], 8: [0.44, 0.42], 11: [0.62, 0.75], 12: [0.38, 0.75] };
  for (const [i, [x, y, v = 0.9]] of Object.entries({ ...base, ...pts })) { P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 3] = v; }
  return { pose: { pts: P }, aspect: 1 };
}
const O = { 13: [0.75, 0.45], 14: [0.25, 0.45], 15: [0.53, 0.12], 16: [0.47, 0.12] };
const run = (det, fr) => det.create().update(fr, 0).score;
check('比 O（手在頭上碰在一起）', run(armsCircle, pose(O)), 'high');
check('雙手舉高分開', run(armsCircle, pose({ ...O, 15: [0.85, 0.15], 16: [0.15, 0.15] })), 'low');
check('手在臉前面（使用者照片）', run(armsCircle, pose({ 0: [0.47, 0.75], 11: [0.40, 0.86], 12: [0.82, 0.74], 13: [0.29, 0.59], 14: [0.79, 0.48], 15: [0.36, 0.50], 16: [0.60, 0.48] })), 'low');
check('手放下', run(armsCircle, pose({ 13: [0.66, 1.0], 14: [0.34, 1.0], 15: [0.66, 1.2], 16: [0.34, 1.2] })), 'low');
const X = { 13: [0.62, 0.85], 14: [0.38, 0.85], 15: [0.45, 0.6], 16: [0.55, 0.6] };
check('比 X（胸前交叉）', run(armsCross, pose(X)), 'high');
check('雙手抱胸', run(armsCross, pose({ ...X, 15: [0.45, 0.86], 16: [0.55, 0.86] })), 'low');
check('雙手交疊（沒交叉）', run(armsCross, pose({ ...X, 15: [0.56, 0.62], 16: [0.44, 0.62] })), 'low');
check('比 O 不會算 X', run(armsCross, pose(O)), 'low');

// 臉＋手
function face() {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries({ 10: [0.5, 0.25], 152: [0.5, 0.6], 234: [0.4, 0.42], 454: [0.6, 0.42] })) { pts[i * 3] = x; pts[i * 3 + 1] = y; }
  return { pts, blend: {} };
}
function palmHand(x, y) {
  const pts = new Float32Array(21 * 3);
  for (let i = 0; i < 21; i++) { pts[i * 3] = x + ((i % 5) - 2) * 0.01; pts[i * 3 + 1] = y + (i % 3 - 1) * 0.01; }
  return { pts, side: 'Right' };
}
function bonk(ys) {
  const det = headBonk.create();
  let max = 0;
  ys.forEach((y, k) => { const fr = { face: face(), aspect: 1, hands: y == null ? [] : [palmHand(0.5, y)] }; max = Math.max(max, det.update(fr, k * 67).score); });
  return max;
}
check('敲頭（往下敲停在頭頂）', bonk([0.0, 0.0, 0.07, 0.14, 0.15, 0.15]), 'high');
check('敲頭（敲到手不見）', bonk([0.0, 0.0, 0.07, 0.15, null, null]), 'high');
check('手放下經過臉', bonk([0.0, 0.0, 0.07, 0.14, 0.3, 0.5, 0.7]), 'low');
check('慢慢把手放到頭上', bonk([0.0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.14, 0.15]), 'low');

function twoHand(bx, by, dx, dy, midUp = true) {
  const pts = new Float32Array(21 * 3), nx = -dy, ny = dx;
  const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
  const at = (s, n) => [bx + dx * s + nx * n, by + dy * s + ny * n];
  set(0, ...at(-0.1, 0)); set(9, ...at(0, 0)); set(5, ...at(0, 0.02)); set(13, ...at(0, -0.02)); set(17, ...at(-0.01, -0.04));
  set(6, ...at(0.04, 0.02)); set(8, ...at(0.09, 0.02)); set(10, ...at(0.04, 0)); set(12, ...(midUp ? at(0.09, 0) : at(0.02, 0)));
  set(14, ...at(0.03, -0.02)); set(16, ...at(0.005, -0.02)); set(18, ...at(0.02, -0.04)); set(20, ...at(0.0, -0.04));
  return { pts, side: 'x' };
}
const sign = (hands, n = 3) => { const d = crossSign.create(); let m = 0; for (let k = 0; k < n; k++) m = Math.max(m, d.update({ hands, aspect: 1 }, k * 67).score); return m; };
const CROSS = [twoHand(0.5, 0.55, 0, -1), twoHand(0.445, 0.5, 1, 0)];
check('十字印（兩指）', sign(CROSS), 'high');
check('十字印（單根食指）', sign([twoHand(0.5, 0.55, 0, -1, false), twoHand(0.435, 0.49, 1, 0, false)]), 'high');
check('兩手食指平行', sign([twoHand(0.5, 0.55, 0, -1, false), twoHand(0.55, 0.55, 0, -1, false)]), 'low');
check('兩手都比 YA（平行）', sign([twoHand(0.5, 0.55, 0, -1), twoHand(0.6, 0.55, 0, -1)]), 'low');
check('十字但兩手離很遠', sign([twoHand(0.3, 0.55, 0, -1), twoHand(0.6, 0.5, 1, 0)]), 'low');
{ const d = crossSign.create(); let last = 0; for (let k = 0; k < 30; k++) last = d.update({ hands: CROSS, aspect: 1 }, k * 67).score;
  check('一直結著不放（不會再觸發）', last, 'low'); }
{ // 備援：只抓到一隻手＋身體
  const P = pose({ 0: [0.5, 0.45], 15: [0.47, 0.55], 16: [0.55, 0.5], 19: [0.47, 0.45], 20: [0.45, 0.5] }).pose;
  const d = crossSign.create(); let m = 0;
  for (let k = 0; k < 4; k++) m = Math.max(m, d.update({ hands: [twoHand(0.5, 0.55, 0, -1)], pose: P, aspect: 1 }, k * 67).score);
  check('只抓到一隻手（身體備援）', m, 'high');
  const P2 = pose({ 0: [0.5, 0.45], 15: [0.47, 0.55], 16: [0.55, 0.5], 19: [0.47, 0.45], 20: [0.55, 0.4] }).pose;
  const d2 = crossSign.create(); m = 0;
  for (let k = 0; k < 4; k++) m = Math.max(m, d2.update({ hands: [twoHand(0.5, 0.55, 0, -1)], pose: P2, aspect: 1 }, k * 67).score);
  check('一隻手＋兩手平行（身體）', m, 'low');
}

// 0.17.0 雙手比 YA（放煙火）
import doubleV from '../src/detectors/double-v.js';
// 直立的手：手腕在下，手指往上；ext＝哪幾根伸直（i 食指 m 中指 r 無名 p 小指），spread＝食指中指各往外偏幾度
function vHand(cx, cy, ext = 'im', spread = 12, s = 0.08) {
  const pts = new Float32Array(21 * 3);
  const set = (i, x, y) => { pts[i * 3] = cx + x * s; pts[i * 3 + 1] = cy + y * s; };
  set(0, 0, 1);
  const base = { i: [-0.35, 0, 5], m: [-0.1, 0, 9], r: [0.15, 0, 13], p: [0.38, 0.1, 17] };
  for (const [f, [bx, by, b]] of Object.entries(base)) {
    const deg = f === 'i' ? -spread : f === 'm' ? spread : 0, a = deg * Math.PI / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    set(b, bx, by);
    if (ext.includes(f)) { for (let k = 1; k <= 3; k++) set(b + k, bx + dx * 0.33 * k, by + dy * 0.33 * k); }
    else { set(b + 1, bx, by - 0.3); set(b + 2, bx, by - 0.15); set(b + 3, bx, by + 0.15); } // 彎回掌心
  }
  set(1, -0.45, 0.8); set(2, -0.6, 0.6); set(3, -0.6, 0.45); set(4, -0.4, 0.35);
  return { pts, side: 'Right' };
}
const dv = (hands) => doubleV.create().update({ hands, aspect: 1 }).score;
check('雙手比 YA', dv([vHand(0.25, 0.5), vHand(0.75, 0.5)]), 'high');
check('只有一隻手比 YA', dv([vHand(0.25, 0.5)]), 'low');
check('兩指併攏（瞬移手勢）', dv([vHand(0.25, 0.5, 'im', 0), vHand(0.75, 0.5, 'im', 0)]), 'low');
check('手張開（五指）', dv([vHand(0.25, 0.5, 'imrp'), vHand(0.75, 0.5, 'imrp')]), 'low');
check('食指朝上（只有一指）', dv([vHand(0.25, 0.5, 'i'), vHand(0.75, 0.5, 'i')]), 'low');
check('兩手疊在一起', dv([vHand(0.5, 0.5), vHand(0.52, 0.5)]), 'low');

// 0.22.0 一手比兩指＋另一手畫圈（極光之門）
import circleDraw from '../src/detectors/circle-draw.js';
function drawRun(right, { ext = 'im', ms = 2000, miss = () => false, det = circleDraw.create({}), t0 = 0 } = {}) {
  let m = 0, fires = 0, was = false;
  for (let t = 0; t <= ms; t += 67) {
    const [x, y] = right(t), hands = [vHand(0.3, 0.5, ext)];
    if (!miss(t)) hands.push(vHand(x, y, 'i'));
    const s = det.update({ hands, aspect: 1 }, t0 + t).score;
    m = Math.max(m, s); if (s >= 1 && !was) fires++; was = s >= 1;
  }
  return { m, fires, det };
}
const circ = (T, r = 0.09) => (t) => [0.7 + r * Math.cos(t / T * 6.283), 0.5 + r * Math.sin(t / T * 6.283)];
check('兩指＋畫圈', drawRun(circ(900)).m, 'high');
check('兩指＋畫橢圓（慢、漏抓）', drawRun((t) => [0.7 + 0.11 * Math.cos(t / 210), 0.5 - 0.06 * Math.sin(t / 210)], { miss: (t) => (t / 67 | 0) % 4 === 0 }).m, 'high');
check('兩指＋另一手不動', drawRun(() => [0.7, 0.5]).m, 'low');
check('兩指＋另一手左右揮', drawRun((t) => [0.7 + 0.12 * Math.sin(t / 150), 0.5 + 0.01 * Math.cos(t / 90)]).m, 'low');
check('手張開＋另一手畫圈', drawRun(circ(900), { ext: 'imrp' }).m, 'low');
{ const r = drawRun(circ(900), { ms: 6000 }); check('一直畫不停只算一次', r.fires === 1 ? 1 : 0, 'high');
  drawRun(() => [0.79, 0.5], { ms: 1200, det: r.det, t0: 6067 });
  check('停一下再畫＝第二次', drawRun(circ(900), { det: r.det, t0: 7400 }).fires === 1 ? 1 : 0, 'high'); }

console.log(fail ? `\n${fail} 個失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
