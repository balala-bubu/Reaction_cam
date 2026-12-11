// 0.13.0 死亡球觸發器（合成關鍵點）：食指舉過頭＝集氣、手一甩＝丟出去
// 用法：node test/death-ball.test.mjs
import deathBall from '../src/detectors/death-ball.js';

let fail = 0;
const check = (name, ok, v) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${name.padEnd(26)} ${v}`); };

function face() {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries({ 10: [0.5, 0.35], 152: [0.5, 0.65] })) { pts[i * 3] = x; pts[i * 3 + 1] = y; }
  return { pts, blend: {} };
}
// 手：手腕在 (x, y)，手指朝 dir（index＝食指伸直，其他三指彎）；s＝手掌長
function hand(x, y, { up = true, idx = true, s = 0.1 } = {}) {
  const pts = new Float32Array(21 * 3);
  const set = (i, px, py) => { pts[i * 3] = px; pts[i * 3 + 1] = py; };
  const d = up ? [0, -1] : [0, 1];
  const P = (along, side) => [x + d[0] * along * s - d[1] * side * s, y + d[1] * along * s + d[0] * side * s];
  set(0, ...P(0, 0));
  const fingers = [[5, 0.3], [9, 0.1], [13, -0.1], [17, -0.3]];
  fingers.forEach(([b, side], k) => {
    set(b, ...P(1, side));
    const straight = k === 0 ? idx : false;
    set(b + 1, ...P(straight ? 1.35 : 1.3, side)); // PIP
    set(b + 2, ...P(straight ? 1.65 : 1.05, side));
    set(b + 3, ...P(straight ? 1.9 : 0.85, side)); // 指尖
  });
  for (let i = 1; i <= 4; i++) set(i, ...P(0.3 + i * 0.1, 0.45));
  return { pts, side: 'Right' };
}
const fr = (hands) => ({ face: face(), aspect: 1, hands });
const score = (h) => deathBall.create().update(fr([h]), 0).score;

check('食指舉過頭', score(hand(0.55, 0.15)) >= 0.8, score(hand(0.55, 0.15)).toFixed(2));
check('食指朝上在臉旁邊（猴子）', score(hand(0.65, 0.6)) < 0.3, score(hand(0.65, 0.6)).toFixed(2));
check('舉高握拳', score(hand(0.55, 0.15, { idx: false })) < 0.3, score(hand(0.55, 0.15, { idx: false })).toFixed(2));
check('舉高但食指朝下', score(hand(0.55, 0.05, { up: false })) < 0.3, score(hand(0.55, 0.05, { up: false })).toFixed(2));

// 集氣 1 秒，然後 0.27 秒內往右下甩
function run(path) {
  const det = deathBall.create();
  let t = 0, r = null, pushed = null;
  for (let i = 0; i < 15; i++) r = det.update(fr([hand(0.55, 0.15)]), (t += 67));
  for (const p of path) { r = det.update(fr(p ? [hand(p[0], p[1], { idx: p[2] ?? true, s: p[3] ?? 0.1 })] : []), (t += 67)); if (r.info.push) pushed = r.info.aim; }
  return pushed;
}
let a = run([[0.62, 0.25, false], [0.72, 0.4, false], [0.8, 0.55, false]]);
check('甩到右下 → 丟出去', !!a && a.k === 1 && a.dx > 0.3 && a.dy > 0.5, a ? `dx ${a.dx.toFixed(2)} dy ${a.dy.toFixed(2)}` : '沒丟');
a = run([[0.6, 0.25], null, null]);
check('甩太快手不見 → 還是丟出去', !!a, a ? `dx ${a.dx.toFixed(2)} dy ${a.dy.toFixed(2)}` : '沒丟');
a = run([[0.55, 0.16, true, 0.115], [0.55, 0.17, true, 0.13], [0.55, 0.17, true, 0.15]]);
check('往鏡頭推（手變大）→ 砸螢幕', !!a && a.k === 0, a ? `k ${a.k}` : '沒丟');
a = run([[0.56, 0.16], [0.57, 0.17], [0.58, 0.18], [0.59, 0.19], [0.6, 0.2]]);
check('慢慢移動 → 不丟', !a, a ? '丟了' : '沒丟');

console.log(fail ? `\n✗ ${fail} 項沒過` : '\n全部通過');
process.exit(fail ? 1 : 0);
