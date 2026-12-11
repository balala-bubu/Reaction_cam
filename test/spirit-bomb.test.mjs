// 0.14.0 元氣彈觸發器（合成關鍵點）：雙手高舉過頭＝集氣、往下揮＝丟出去；跟 Absolute Cinema、比 O 分開
// 用法：node test/spirit-bomb.test.mjs
import spiritBomb from '../src/detectors/spirit-bomb.js';
import handsUp from '../src/detectors/hands-up.js';
import armsCircle from '../src/detectors/arms-circle.js';

let fail = 0;
const check = (name, ok, v) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${name.padEnd(28)} ${v}`); };

// 臉：額頭 (0.5, 0.4)、下巴 (0.5, 0.7)（臉長 0.3）；眼睛 33／263
function face() {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries({ 10: [0.5, 0.4], 152: [0.5, 0.7], 33: [0.45, 0.5], 263: [0.55, 0.5] })) { pts[i * 3] = x; pts[i * 3 + 1] = y; }
  return { pts, blend: {} };
}
// 張開的手：手腕 (x, y)，手指朝上；s＝手掌長
function hand(x, y, { s = 0.09, open = true } = {}) {
  const pts = new Float32Array(21 * 3);
  const set = (i, px, py) => { pts[i * 3] = px; pts[i * 3 + 1] = py; };
  set(0, x, y);
  [[5, -0.3], [9, -0.1], [13, 0.1], [17, 0.3]].forEach(([b, side]) => {
    const P = (al) => [x + side * s, y - al * s];
    set(b, ...P(1)); set(b + 1, ...P(open ? 1.35 : 1.3)); set(b + 2, ...P(open ? 1.65 : 1.05)); set(b + 3, ...P(open ? 1.9 : 0.85));
  });
  for (let i = 1; i <= 4; i++) set(i, x - s * (0.4 + i * 0.1), y - s * 0.3 * i);
  return { pts, side: 'Right' };
}
const fr = (hands, pose) => ({ face: face(), aspect: 1, hands, pose });
const sb = (hs) => spiritBomb.create().update(fr(hs), 0).score;
const cin = (hs) => handsUp.create().update(fr(hs), 0).score;

let H = [hand(0.32, 0.12), hand(0.68, 0.12)];
check('雙手高舉過頭 → 元氣彈', sb(H) >= 0.8, `元氣彈 ${sb(H).toFixed(2)}・Cinema ${cin(H).toFixed(2)}`);
H = [hand(0.08, 0.45), hand(0.92, 0.45)];
check('手在頭兩側（Cinema）→ 不是', sb(H) < 0.2 && cin(H) > 0.6, `元氣彈 ${sb(H).toFixed(2)}・Cinema ${cin(H).toFixed(2)}`);
H = [hand(0.45, 0.12), hand(0.55, 0.12)];
check('手在頭頂碰在一起（比 O）→ 不是', sb(H) < 0.2, sb(H).toFixed(2));
H = [hand(0.32, 0.12, { open: false }), hand(0.68, 0.12, { open: false })];
check('舉高握拳 → 不是', sb(H) < 0.2, sb(H).toFixed(2));
check('只有一隻手 → 不是', sb([hand(0.32, 0.12)]) < 0.2, sb([hand(0.32, 0.12)]).toFixed(2));

// 身體備援：手超出畫面（只有身體）
function pose(wy, wx = 0.22) {
  const P = new Float32Array(33 * 4).fill(0);
  const set = (i, x, y) => { P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 3] = 0.9; };
  set(0, 0.5, 0.58); set(11, 0.68, 0.85); set(12, 0.32, 0.85); // 肩寬 0.36
  set(13, 0.5 + wx, wy + 0.25); set(14, 0.5 - wx, wy + 0.25); set(15, 0.5 + wx, wy); set(16, 0.5 - wx, wy);
  return { pts: P };
}
let ps = spiritBomb.create().update(fr([], pose(0.1)), 0).score;
check('手出畫面、身體舉高 → 元氣彈', ps >= 0.8, ps.toFixed(2));
const oS = armsCircle.create().update(fr([], pose(0.1)), 0).score;
check('同一個姿勢不是比 O', oS < 0.5, oS.toFixed(2));
ps = spiritBomb.create().update(fr([], pose(0.4)), 0).score;
check('身體：手只到頭的高度 → 不是', ps < 0.2, ps.toFixed(2));

// 集氣 1 秒後揮
function run(path) {
  const det = spiritBomb.create();
  let t = 0, r = null, pushed = null;
  for (let i = 0; i < 15; i++) r = det.update(fr([hand(0.32, 0.12), hand(0.68, 0.12)]), (t += 67));
  for (const p of path) { r = det.update(fr(p ? [hand(0.5 - p[2] + p[0], p[1]), hand(0.5 + p[2] + p[0], p[1])] : []), (t += 67)); if (r.info.push) pushed = r.info.aim; }
  return pushed;
}
let a = run([[0, 0.25, 0.18], [0, 0.4, 0.18], [0, 0.55, 0.18]]);
check('兩手往下揮 → 砸向螢幕', !!a && a.k === 0, a ? `k ${a.k}` : '沒丟');
a = run([[0.1, 0.13, 0.18], [0.22, 0.14, 0.18], [0.34, 0.15, 0.18]]);
check('往右揮 → 往右丟', !!a && a.k === 1 && a.dx > 0.8, a ? `dx ${a.dx.toFixed(2)}` : '沒丟');
a = run([[0, 0.2, 0.18], null, null]);
check('揮太快手不見 → 還是丟出去', !!a, a ? `k ${a.k}` : '沒丟');
a = run([[0, 0.13, 0.18], [0, 0.14, 0.18], [0, 0.15, 0.18], [0, 0.16, 0.18], [0, 0.17, 0.18]]);
check('慢慢放下 → 不丟', !a, a ? '丟了' : '沒丟');

console.log(fail ? `\n✗ ${fail} 項沒過` : '\n全部通過');
process.exit(fail ? 1 : 0);
