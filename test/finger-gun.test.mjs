// 開槍測試（不開攝影機）：node test/finger-gun.test.mjs
// 用使用者 0.9.5 截圖跑真的手部模型得到的關鍵點（預備＝食指＋拇指伸直；往上翹＝模型把豎起的手指當拇指）
import gun, { gunPose } from '../src/detectors/finger-gun.js';
import spider, { spiderPose } from '../src/detectors/spider-web.js';
import { Engine } from '../src/page/engine.js';
import { defaultSettings } from '../src/lib/settings.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${msg}`); };
const A = 4 / 3;
const READY = [0.2,0.664,0,0.283,0.592,-0.02,0.341,0.504,-0.051,0.378,0.422,-0.083,0.415,0.341,-0.116,0.297,0.393,-0.089,0.345,0.322,-0.157,0.392,0.257,-0.198,0.429,0.198,-0.223,0.229,0.403,-0.108,0.364,0.502,-0.187,0.396,0.598,-0.197,0.388,0.657,-0.192,0.178,0.467,-0.127,0.317,0.589,-0.196,0.329,0.651,-0.174,0.304,0.671,-0.146,0.139,0.551,-0.149,0.243,0.628,-0.193,0.271,0.662,-0.176,0.26,0.667,-0.153];
const FLICK = [0.211,0.69,0,0.286,0.628,-0.071,0.335,0.524,-0.122,0.391,0.437,-0.168,0.434,0.346,-0.211,0.22,0.43,-0.131,0.261,0.47,-0.232,0.312,0.54,-0.291,0.353,0.604,-0.316,0.132,0.472,-0.128,0.219,0.616,-0.223,0.28,0.686,-0.24,0.321,0.736,-0.238,0.076,0.547,-0.133,0.163,0.696,-0.207,0.227,0.741,-0.191,0.272,0.762,-0.164,0.036,0.633,-0.148,0.102,0.743,-0.198,0.156,0.77,-0.195,0.196,0.769,-0.18];
// 以手腕為中心轉 deg 度（正＝槍管往上抬；這隻手槍管朝右上，所以在畫面上是逆時針）
function rot(src, deg) {
  const p = new Float32Array(src), r = (-deg * Math.PI) / 180, cx = p[0] * A, cy = p[1];
  for (let i = 0; i < 21; i++) {
    const x = p[i * 3] * A - cx, y = p[i * 3 + 1] - cy;
    p[i * 3] = (cx + x * Math.cos(r) - y * Math.sin(r)) / A; p[i * 3 + 1] = cy + x * Math.sin(r) + y * Math.cos(r);
  }
  return { pts: p, side: 'Right' };
}
const fr = (hs) => ({ hands: hs, aspect: A });

// 1. 手勢分數（真實關鍵點）
{
  // 蜘蛛人手勢（合成，跟 spider-web.test 同一隻手）不會被當成手槍
  const pts = new Float32Array(63); const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
  set(0, 0.5, 0.8); set(1, 0.45, 0.75); set(2, 0.4, 0.7); set(3, 0.35, 0.66); set(4, 0.29, 0.62);
  for (const [m, x, ext] of [[5, 0.44, 1], [9, 0.49, 0], [13, 0.54, 0], [17, 0.58, 1]]) {
    set(m, x, 0.62); set(m + 1, x, 0.55);
    if (ext) { set(m + 2, x, 0.5); set(m + 3, x, 0.45); } else { set(m + 2, x, 0.6); set(m + 3, x, 0.66); }
  }
  check(gunPose({ pts }, 16 / 9).pose < 0.3 && spiderPose({ pts }, 16 / 9) > 0.8, `蜘蛛人手勢 → 不是手槍（手槍 ${gunPose({ pts }, 16 / 9).pose.toFixed(2)}、蜘蛛 ${spiderPose({ pts }, 16 / 9).toFixed(2)}）`);
}
check(gunPose({ pts: new Float32Array(READY) }, A).pose >= 0.8, '使用者預備姿勢（截圖二）→ 手槍手勢高');
check(gunPose({ pts: new Float32Array(FLICK) }, A).loose >= 0.8, '使用者往上翹（截圖一）→ 寬鬆手勢還是高（翹的途中用來追角度）');
// 張開手掌：其他三根指尖拉得跟食指一樣遠
{
  const p = new Float32Array(READY);
  for (const [tip, mcp] of [[12, 9], [16, 13], [20, 17]]) { p[tip * 3] = p[mcp * 3] + (p[8 * 3] - p[5 * 3]) * 1.05; p[tip * 3 + 1] = p[mcp * 3 + 1] + (p[8 * 3 + 1] - p[5 * 3 + 1]) * 1.05; }
  check(gunPose({ pts: p }, A).pose < 0.3, '張開手掌 → 手槍手勢低');
}

const SIDE = [0.491,0.757,0,0.474,0.689,0.021,0.471,0.619,0.021,0.473,0.559,0.015,0.463,0.519,0.008,0.473,0.567,0.003,0.521,0.495,-0.007,0.547,0.458,-0.01,0.563,0.427,-0.011,0.489,0.571,-0.017,0.548,0.497,-0.026,0.57,0.457,-0.028,0.579,0.419,-0.028,0.509,0.591,-0.035,0.581,0.552,-0.043,0.579,0.597,-0.034,0.564,0.619,-0.026,0.534,0.622,-0.051,0.589,0.619,-0.053,0.582,0.651,-0.044,0.563,0.663,-0.037];
check(gunPose({ pts: new Float32Array(SIDE) }, A).pose < 0.3, `只伸兩根手指（食指＋中指併攏、拇指收著）→ 不是手槍（${gunPose({ pts: new Float32Array(SIDE) }, A).pose.toFixed(2)}）`);
{
  // 只伸食指、拇指收在食指旁邊（指人）→ 不是手槍
  const p = new Float32Array(READY);
  p[4 * 3] = p[6 * 3] - 0.01; p[4 * 3 + 1] = p[6 * 3 + 1] + 0.08; p[3 * 3] = p[5 * 3] - 0.01; p[3 * 3 + 1] = p[5 * 3 + 1] + 0.06;
  check(gunPose({ pts: p }, A).pose < 0.3, `只伸食指、拇指收著 → 不是手槍（${gunPose({ pts: p }, A).pose.toFixed(2)}）`);
}
{
  // 只伸兩根手指 往上翹 → 不開槍
  const d = gun.create({ flick: 12 }); let t = 0, shot = null;
  const two = (ang) => { const r = rot(Array.from(SIDE), ang); return r; };
  for (const ang of [0, 0, 0, 0, 0, 0, 10, 30, 30, 30]) { const r = d.update(fr([two(ang)]), (t += 66)); shot ||= r.info.shot; }
  check(!shot, '只伸兩根手指往上翹 → 不開槍');
}

for (const [n, arr] of [['預備', READY], ['往上翹', FLICK], ['側面兩指', SIDE]]) {
  const sp = spiderPose({ pts: new Float32Array(arr) }, A);
  check(sp < 0.3, `手槍${n}姿勢不會被當成蜘蛛人手勢（${sp.toFixed(2)}）`);
}

// 2. 往上翹：每 66ms 偵測一次，手部模型隔一次才更新
// 0.9.11 使用者 Meet 截圖：往上翹完，中指跟著食指一起伸直、拇指縮進去（16:9）
const TWOUP = [0.669,0.777,0,0.621,0.732,-0.007,0.607,0.663,-0.014,0.607,0.609,-0.025,0.613,0.573,-0.035,0.638,0.591,-0.004,0.625,0.517,-0.026,0.621,0.467,-0.039,0.622,0.425,-0.048,0.666,0.593,-0.015,0.644,0.511,-0.044,0.631,0.457,-0.061,0.625,0.41,-0.068,0.687,0.611,-0.029,0.628,0.583,-0.06,0.617,0.637,-0.054,0.624,0.671,-0.04,0.699,0.641,-0.044,0.642,0.632,-0.063,0.633,0.671,-0.055,0.64,0.696,-0.043];
{
  const g = gunPose({ pts: new Float32Array(TWOUP) }, 16 / 9);
  check(g.pose < 0.3 && g.track >= 0.6, `翹完變兩指併攏（截圖三）→ 不是完整手槍（${g.pose.toFixed(2)}）但可以追角度（${g.track.toFixed(2)}）`);
  // 兩張截圖比例和位置不同。先驗證原始跨位置資料不能串接成一次動作。
  const prepare = () => {
    const d = gun.create();
    for (let i = 1; i <= 8; i++) {
      const r = d.update(fr([{ pts: new Float32Array(READY) }]), i * 33);
      if (r.info.shot) throw Error('預備階段誤觸');
    }
    return d;
  };
  const swapped = prepare();
  for (const t of [297, 330, 363]) {
    const other = swapped.update({ hands: [{ pts: new Float32Array(TWOUP) }], aspect: 16 / 9 }, t);
    check(!other.info.shot, '不同位置的手不能接續預備手勢');
  }
  // 保留真實手形及角度，將手腕對齊同一位置，轉回預備影格的長寬比。
  const aligned = new Float32Array(TWOUP);
  for (let i = 0; i < aligned.length; i += 3) {
    aligned[i] = READY[0] + (TWOUP[i] - TWOUP[0]) * (16 / 9) / A;
    aligned[i + 1] = READY[1] + TWOUP[i + 1] - TWOUP[1];
  }
  const d = prepare(), ids = new Set();
  let r;
  for (const t of [297, 330, 363]) {
    r = d.update(fr([{ pts: aligned.slice(), sampleAt: t }]), t);
    if (t === 297) check(!r.info.shot, '單一樣本尚未確認');
    if (r.info.shot) ids.add(r.info.shot.id);
  }
  check(ids.size === 1, '同一隻手翹起後變兩指併攏，確認後只觸發一次');
  check(r.score >= 0.3, `翹完維持兩指併攏 → 分數不掉（${r.score.toFixed(2)}），連發模式不會被取消`);
}

function run(angles, src = READY, cfg = {}) {
  const d = gun.create({ flick: 12, gap: 300 });
  let t = 0, shots = [], last = null;
  for (const ang of angles) for (let k = 0; k < 2; k++) {
    if (k === 0) last = ang == null ? null : rot(src, ang);
    const r = d.update(fr(last ? [last] : []), (t += 66), cfg);
    if (r.info.shot && !shots.some((s) => s.id === r.info.shot.id)) shots.push(r.info.shot);
  }
  return shots;
}
const still = Array(8).fill(0);
check(run([...still, 3, -2, 2, -3, 1, 0, ...still]).length === 0, '比著手勢、手輕微晃動（±3°）→ 不開槍');
check(run([...still, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]).length === 0, '慢慢轉上去（每 0.13 秒 2°）→ 不開槍');
{
  const s = run([...still, 10, 25, 25, ...still]);
  check(s.length === 1, `快速往上翹 25° → 開一槍（${s.length}）`);
  check(s[0] && s[0].dx > 0 && s[0].dy < 0, '槍口方向＝翹之前的槍管方向（右上）');
}
check(run([...still, 10, 25, 25, 25, 0, 0, 0, 0, 10, 25, 25]).length === 2, '放回來再翹 → 連發第二槍');
check(run([...still, 8, 8, ...still], READY, { flick: 6 }).length === 1, '設定 flick 6 → 翹 8° 也算');
{
  // 快速連發：手部模型每次都更新（fastHands），一秒翹 4 下
  const d = gun.create({ flick: 12, gap: 150 });
  let t = 0, ids = new Set();
  const seq = [...Array(6).fill(0), ...[0, 20, 0, 20, 0, 20, 0, 20].flatMap((x) => [x, x, x, x])];
  for (const ang of seq) { const r = d.update(fr([rot(READY, ang)]), (t += 33)); if (r.info.shot) ids.add(r.info.shot.id); }
  check(ids.size === 4, `快速連發（每 0.25 秒翹一下）→ 4 槍（${ids.size}）`);
  check(gun.fastHands === true, '開槍要求手部模型每次都跑（fastHands）');
}
{
  // 子彈打在翹之前指的地方：預備姿勢的槍口，不是翹起來之後的
  const s = run([...still, 10, 25, 25]);
  const g0 = gunPose(rot(READY, 0), A);
  check(s[0] && Math.hypot(s[0].x - g0.tip[0], s[0].y - g0.tip[1]) < 0.01, '子彈位置＝翹之前的槍口');
}

// 3. 引擎：第一槍開始手槍模式（播「砰」）→ 連發 → 手放下 → 結束；不會順便觸發別的反應
{
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  let played = 0;
  const mixer = { ensure: () => ctxStub, play(b) { if (b) played++; return { stop() {} }; }, setMonitorVolume() {} };
  const e = new Engine(mixer); e.settings = defaultSettings();
  let t = 0, last = null;
  const fakeCtx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  const realNow = performance.now.bind(performance);
  const step = (ang) => {
    for (let k = 0; k < 2; k++) {
      if (k === 0) last = ang == null ? null : rot(READY, ang);
      e.onDetection(fr(last ? [last] : []), (t += 66));
      e.hasActive(t);
      performance.now = () => t; e.render(fakeCtx, 1280, 720, t); performance.now = realNow;
    }
  };
  for (let i = 0; i < 8; i++) step(0);
  check(!e.active.length, '只比手勢不翹 → 不觸發');
  [10, 25].forEach(step);
  check(e.active[0]?.phase === 'charge' && e.active[0].st.r.id === 'finger-gun', `往上翹 → 開始手槍模式（${e.active[0]?.phase}）`);
  check(played === 1, `第一槍「砰」（${played} 次）`);
  [25, 25, 0, 0, 0, 0, 10, 25, 25].forEach(step);
  check(played === 2, `再翹一次 → 第二槍「砰」（共 ${played} 次）`);
  for (let i = 0; i < 10; i++) step(null);
  check(e.active[0]?.phase === 'cancel' || !e.active.length, `手放下 1 秒 → 結束手槍模式（${e.active[0]?.phase ?? '已結束'}）`);
  const others = e.states.filter((x) => x.fired && x.r.id !== 'finger-gun').map((x) => x.r.id);
  check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
}

// 4. 疊加（0.9.6）：開槍模式中可以同時放蜘蛛絲、龜派氣功；普通彈圖反應不能插進來；開槍淡掉中可以馬上再開
{
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  const mixer = { ensure: () => ctxStub, play() { return { stop() {} }; }, setMonitorVolume() {} };
  const e = new Engine(mixer); e.settings = defaultSettings();
  check(e.needsHands() === 'fast', `開槍有啟用 → 手部模型每次都跑（${e.needsHands()}）`);
  let t = 0, last = null;
  const fakeCtx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.OffscreenCanvas ??= class { constructor() { return { getContext: () => fakeCtx }; } };
  const step = (ang) => { for (let k = 0; k < 2; k++) { if (k === 0) last = ang == null ? null : rot(READY, ang); e.onDetection(fr(last ? [last] : []), (t += 66)); e.hasActive(t); e.render(fakeCtx, 1280, 720, t); } };
  for (let i = 0; i < 8; i++) step(0);
  [10, 25].forEach(step);
  check(e.fire('spider-web', t), '開槍模式中 → 蜘蛛絲可以一起開始');
  check(e.fire('kamehameha', t), '開槍模式中 → 龜派氣功可以一起集氣');
  const ids = () => e.active.map((a) => a.st.r.id + ':' + a.phase).join('、');
  check(e.active.length === 3, `畫面上同時 3 個效果（${ids()}）`);
  for (let i = 0; i < 12; i++) step(null);
  const gunPhase = e.active.find((a) => a.st.r.id === 'finger-gun')?.phase;
  check(gunPhase === 'cancel', `手放下 → 開槍模式結束、彈孔照時間淡掉（${gunPhase}）`);
  for (let i = 0; i < 8; i++) step(0);
  [10, 25].forEach(step);
  const n = e.active.filter((a) => a.st.r.id === 'finger-gun').length;
  check(e.active.some((a) => a.st.r.id === 'finger-gun' && a.phase === 'charge') && n === 2, `彈孔還在淡的時候再開槍 → 馬上開始新的一輪（開槍 ${n} 份：${ids()}）`);
}

// 5. 蜘蛛人手勢揮／翹（0.9.7）：不會開槍
{
  const pts = new Float32Array(63); const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
  set(0, 0.5, 0.8); set(1, 0.45, 0.75); set(2, 0.4, 0.7); set(3, 0.35, 0.66); set(4, 0.29, 0.62);
  for (const [m, x, ext] of [[5, 0.44, 1], [9, 0.49, 0], [13, 0.54, 0], [17, 0.58, 1]]) {
    set(m, x, 0.62); set(m + 1, x, 0.55);
    if (ext) { set(m + 2, x, 0.5); set(m + 3, x, 0.45); } else { set(m + 2, x, 0.6); set(m + 3, x, 0.66); }
  }
  const sp = Array.from(pts);
  const s = run([...still, 10, 30, 30, ...still], sp);
  check(s.length === 0, `蜘蛛人手勢往上翹 → 不開槍（${s.length}）`);
  // 蜘蛛人手勢剛放下、馬上變手槍翹：0.6 秒內不開槍；之後就可以
  const d = gun.create({ flick: 12 });
  let t = 0, shot = null;
  for (let i = 0; i < 6; i++) d.update(fr([{ pts: new Float32Array(sp) }]), (t += 66));
  for (const ang of [0, 0, 25, 25]) { const r = d.update(fr([rot(READY, ang)]), (t += 66)); shot ||= r.info.shot; }
  check(!shot, '蜘蛛人手勢之後 0.3 秒內翹 → 不開槍');
  for (const ang of [...Array(12).fill(0), 10, 25, 25]) { const r = d.update(fr([rot(READY, ang)]), (t += 66)); shot ||= r.info.shot; }
  check(!!shot, '過一陣子再比手槍翹 → 正常開槍');
}

// 6. 龜派氣功集氣／發射中（0.9.8）：手槍往上翹不會開槍、也不會開始新的開槍模式
{
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  const mixer = { ensure: () => ctxStub, play() { return { stop() {} }; }, setMonitorVolume() {} };
  const e = new Engine(mixer); e.settings = defaultSettings();
  let t = 0, last = null;
  const fakeCtx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  const step = (ang) => { for (let k = 0; k < 2; k++) { if (k === 0) last = rot(READY, ang); e.onDetection(fr([last]), (t += 66)); e.hasActive(t); e.render(fakeCtx, 1280, 720, t); } };
  e.fire('kamehameha', t);
  const ka = e.active.find((a) => a.st.r.id === 'kamehameha');
  ka.lostAt = null; e.states.find((s) => s.r.id === 'kamehameha').r.effect.params.graceMs = 1e9; // 測試：讓集氣一直維持
  for (let i = 0; i < 8; i++) step(0);
  [10, 25, 25].forEach(step);
  check(!e.active.some((a) => a.st.r.id === 'finger-gun'), `龜派氣功集氣中 → 手槍往上翹不會開槍（${e.active.map((a) => a.st.r.id + ':' + a.phase).join('、')}）`);
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
