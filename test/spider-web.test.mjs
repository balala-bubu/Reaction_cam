// 蜘蛛絲測試（不開攝影機）：node test/spider-web.test.mjs
import spider, { spiderPose } from '../src/detectors/spider-web.js';
import shaka from '../src/detectors/shaka.js';
import pointingUp from '../src/detectors/pointing-up.js';
import { Engine } from '../src/page/engine.js';
import { defaultSettings } from '../src/lib/settings.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${msg}`); };

// 合成一隻直立的手（跟 detector.test.mjs 同一個做法），可以平移
function hand(ext, ox = 0, oy = 0) {
  const pts = new Float32Array(21 * 3);
  const set = (i, x, y) => { pts[i * 3] = x + ox; pts[i * 3 + 1] = y + oy; };
  set(0, 0.5, 0.8);
  const cols = { index: [5, 0.44], middle: [9, 0.49], ring: [13, 0.54], pinky: [17, 0.58] };
  for (const [name, [mcp, x]] of Object.entries(cols)) {
    set(mcp, x, 0.62); set(mcp + 1, x, 0.55);
    if (ext[name]) { set(mcp + 2, x, 0.5); set(mcp + 3, x, 0.45); } else { set(mcp + 2, x, 0.6); set(mcp + 3, x, 0.66); }
  }
  set(1, 0.45, 0.75); set(2, 0.4, 0.7);
  if (ext.thumb) { set(3, 0.35, 0.66); set(4, 0.29, 0.62); } else { set(3, 0.44, 0.66); set(4, 0.47, 0.64); }
  return { pts, side: 'Right' };
}
const SPIDER = { thumb: true, index: true, pinky: true };
const fr = (hs) => ({ hands: hs, aspect: 16 / 9 });

// 1. 手勢分數
for (const [n, ext, want] of [['蜘蛛人（拇指伸）', SPIDER, 'high'], ['🤘（拇指收）', { index: true, pinky: true }, 'high'],
  ['🤙', { thumb: true, pinky: true }, 'low'], ['張開手掌', { thumb: true, index: true, middle: true, ring: true, pinky: true }, 'low'],
  ['握拳', {}, 'low'], ['食指朝上', { index: true }, 'low']]) {
  const s = spiderPose(hand(ext), 16 / 9);
  check(want === 'high' ? s >= 0.8 : s < 0.3, `${n} → 蜘蛛手勢 ${s.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
}
check(shaka.create().update(fr([hand(SPIDER)])).score < 0.3, '蜘蛛手勢不會被當成 🤙');
check(pointingUp.create().update(fr([hand(SPIDER)])).score < 0.3, '蜘蛛手勢不會被當成食指朝上');

// 2. 揮動：每 66ms 一次偵測，手部模型隔一次才更新（同一個 pts 物件）
function swing(path, ext = SPIDER) {
  const d = spider.create({ swing: 1.3, gap: 350 });
  let t = 0, shots = [], maxIdle = 0, last = null;
  for (const p of path) {
    for (let k = 0; k < 2; k++) {
      const h = p ? (k === 0 || !last ? (last = hand(ext, p[0], p[1])) : last) : null;
      if (!p) last = null;
      const r = d.update(fr(h ? [h] : []), (t += 66));
      if (r.info.shot && !shots.some((s) => s.id === r.info.shot.id)) shots.push(r.info.shot);
      if (!r.info.shot || t - r.info.shot.t > 300) maxIdle = Math.max(maxIdle, r.score);
    }
  }
  return { shots, maxIdle };
}
const still = Array(8).fill([0, 0]);
{
  const { shots, maxIdle } = swing([...still, [0.08, 0], [0.18, 0], [0.3, 0], [0.3, 0], ...still.map(() => [0.3, 0])]);
  check(shots.length === 1 && shots[0].dx > 0.95, `比著手勢往右揮 → 射一發往右（${shots.length} 發、dx ${shots[0]?.dx.toFixed(2)}）`);
  check(maxIdle < 0.6 && maxIdle >= 0.3, `只比手勢不揮 → 分數 ${maxIdle.toFixed(2)}（低於門檻 0.6、高於一半，維持蜘蛛模式）`);
}
{
  const { shots } = swing([...still, [0, -0.06], [-0.04, -0.16], [-0.08, -0.28]]);
  check(shots.length === 1 && shots[0].dy < -0.8 && shots[0].dx < 0, `往左上揮 → 往左上（dx ${shots[0]?.dx.toFixed(2)}、dy ${shots[0]?.dy.toFixed(2)}）`);
}
{
  const { shots } = swing([...still, [0.1, 0], [0.22, 0], null, null, null]);
  check(shots.length === 1 && shots[0].dx > 0.9, `揮太快、手不見了 → 用消失前的方向射（${shots.length} 發）`);
}
{
  const { shots } = swing([...still, [0.04, 0], [0.08, 0], [0.12, 0], [0.16, 0], [0.2, 0]]);
  check(shots.length === 0, `慢慢移動 → 不射（${shots.length} 發）`);
}
{
  const { shots } = swing([...still, [0.1, 0], [0.22, 0], [0.3, 0]], { thumb: true, index: true, middle: true, ring: true, pinky: true });
  check(shots.length === 0, `張開手掌揮手（打招呼）→ 不射（${shots.length} 發）`);
}
{
  const { shots } = swing([...still, [0.15, 0], [0.3, 0], ...Array(5).fill([0.3, 0]), [0.15, 0.05], [0, 0.1], ...Array(5).fill([0, 0.1])]);
  check(shots.length === 2 && shots[1].dx < -0.8, `往右揮、停一下、再往左揮 → 兩發（${shots.length} 發）`);
}

{ // 往鏡頭推：位置不動、手越來越大
  const d = spider.create({ swing: 1.3, gap: 350, push: 1.35 });
  const big = (k) => { const hd = hand(SPIDER); const q = hd.pts; for (let i = 0; i < 21; i++) { q[i * 3] = 0.5 + (q[i * 3] - 0.5) * k; q[i * 3 + 1] = 0.65 + (q[i * 3 + 1] - 0.65) * k; } return hd; };
  let t = 0, shot = null;
  for (const k of [1, 1, 1, 1, 1, 1, 1.25, 1.55, 1.6, 1.6]) { const r = d.update(fr([big(k)]), (t += 132)); if (r.info.shot) shot = r.info.shot; }
  check(shot?.forward === true, `比著手勢往鏡頭推（手變大）→ 往正前方射（${shot ? (shot.forward ? 'forward' : 'dx ' + shot.dx.toFixed(2)) : '沒射'}）`);
  const d2 = spider.create({}); let s2 = null; t = 0;
  for (const k of [1, 1, 1, 1, 1.05, 1.1, 1.15, 1.2, 1.25]) { const r = d2.update(fr([big(k)]), (t += 132)); if (r.info.shot) s2 = r.info.shot; }
  check(!s2, '手慢慢靠近鏡頭 → 不射');
}

// 3. 引擎：第一發開始蜘蛛模式（播音效）→ 連發 → 手放下 → 結束；不會順便觸發別的反應
{
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  let played = 0;
  const mixer = { ensure: () => ctxStub, play(b) { if (b) played++; return { stop() {} }; }, setMonitorVolume() {} };
  const e = new Engine(mixer); e.settings = defaultSettings();
  const st = () => e.states.find((x) => x.r.id === 'spider-web');
  let t = 0, last = null, newShots = 0, lastId = null;
  const fakeCtx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const realNow = performance.now.bind(performance);
  const step = (p, ext = SPIDER) => {
    for (let k = 0; k < 2; k++) {
      const h = p ? (k === 0 ? (last = hand(ext, p[0], p[1])) : last) : null;
      e.onDetection(fr(h ? [h] : []), (t += 66));
      e.hasActive(t);
      performance.now = () => t; e.render(fakeCtx, 1280, 720, t); performance.now = realNow;
      const id = e.active[0]?.live?.shot?.id;
      if (e.active[0]?.phase === 'charge' && id && id !== lastId) { newShots++; lastId = id; }
    }
  };
  for (let i = 0; i < 8; i++) step([0, 0]);
  check(!e.active.length, '只比手勢不揮 → 不觸發');
  [[0.15, 0], [0.3, 0]].forEach((p) => step(p));
  check(e.active[0]?.phase === 'charge' && e.active[0].st.r.id === 'spider-web', `揮一下 → 開始蜘蛛模式（${e.active[0]?.phase}）`);
  check(played === 2, `第一發：射出「咻」＋黏住「啪」（${played} 次）`);
  for (let i = 0; i < 6; i++) step([0.3, 0]);
  [[0.15, 0.05], [0, 0.1]].forEach((p) => step(p));
  for (let i = 0; i < 4; i++) step([0, 0.1]);
  check(newShots === 2 && e.active[0]?.phase === 'charge', `比著手勢再揮 → 連發第二發（共 ${newShots} 發）`);
  check(played === 4, `每一發都播「咻」＋黏住「啪」（共 ${played} 次，應該 4）`);
  for (let i = 0; i < 10; i++) step([0, 0.1], {});
  check(e.active[0]?.phase === 'cancel', `手勢放下 1 秒 → 結束蜘蛛模式，網照自己的時間淡掉（${e.active[0]?.phase}）`);
  const others = e.states.filter((x) => x.fired && x.r.id !== 'spider-web').map((x) => x.r.id);
  check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
