// 不開攝影機的判斷邏輯測試：用合成的臉部關鍵點跑各種情境。
// 用法：node test/detector.test.mjs   （改了觸發器或引擎後都跑一次）
import oneBrowRaise from '../src/detectors/one-brow-raise.js';
import twoFingersForehead from '../src/detectors/two-fingers-forehead.js';
import { Engine } from '../src/page/engine.js';
import { defaultSettings } from '../src/lib/settings.js';

// ---- 合成一張正面的臉（座標 0~1，只填觸發器會用到的點） ----
const BASE = {
  10: [0.5, 0.2], 152: [0.5, 0.85], 1: [0.5, 0.55],
  33: [0.35, 0.45], 263: [0.65, 0.45],
  159: [0.42, 0.44], 145: [0.42, 0.47], 386: [0.58, 0.44], 374: [0.58, 0.47],
  70: [0.36, 0.385], 63: [0.39, 0.38], 105: [0.42, 0.378], 66: [0.45, 0.38], 107: [0.47, 0.385],
  300: [0.64, 0.385], 293: [0.61, 0.38], 334: [0.58, 0.378], 296: [0.55, 0.38], 336: [0.53, 0.385],
};
const L_BROW = [300, 293, 334, 296, 336], R_BROW = [70, 63, 105, 66, 107];

let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);

// pose: { lBrow, rBrow 眉毛往上移（0~1 座標）, lEyeOpen, rEyeOpen 眼睛額外張開, yaw 鼻子橫移, blend 表情係數 }
function face(pose = {}, noise = 0.0015) {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries(BASE)) { pts[i * 3] = x + rand() * noise; pts[i * 3 + 1] = y + rand() * noise; }
  for (const i of L_BROW) pts[i * 3 + 1] -= pose.lBrow || 0;
  for (const i of R_BROW) pts[i * 3 + 1] -= pose.rBrow || 0;
  pts[386 * 3 + 1] -= pose.lEyeOpen || 0; pts[159 * 3 + 1] -= pose.rEyeOpen || 0;
  pts[1 * 3] += pose.yaw || 0;
  const blend = { browOuterUpLeft: 0.05 + rand() * 0.04, browOuterUpRight: 0.05 + rand() * 0.04, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05, ...(pose.blend || {}) };
  return { face: { pts, blend, aspect: 1 } };
}

const RELAX = {};
const RAISE_L = { lBrow: 0.02, lEyeOpen: 0.006, blend: { browOuterUpLeft: 0.55 } };
const SCENES = {
  '放鬆（含輕微抖動）': { pose: RELAX, expect: 'low' },
  '挑左眉': { pose: RAISE_L, expect: 'high' },
  '挑右眉': { pose: { rBrow: 0.02, rEyeOpen: 0.006, blend: { browOuterUpRight: 0.55 } }, expect: 'high' },
  '兩邊眉毛一起挑': { pose: { lBrow: 0.02, rBrow: 0.02, blend: { browOuterUpLeft: 0.55, browOuterUpRight: 0.55 } }, expect: 'low' },
  '眨左眼（右眉相對變高）': { pose: { lBrow: -0.012, lEyeOpen: -0.025, blend: { eyeBlinkLeft: 0.92, browOuterUpRight: 0.3 } }, expect: 'low' },
  '頭轉很側＋挑眉': { pose: { ...RAISE_L, yaw: 0.12 }, expect: 'low' },
};

let fail = 0;
const THR = defaultSettings().reactions['rock-eyebrow'].threshold;
console.log(`門檻 ${THR}\n`);
for (const [name, { pose, expect }] of Object.entries(SCENES)) {
  const det = oneBrowRaise.create();
  for (let i = 0; i < 20; i++) det.update(face(RELAX));       // 先校準
  let max = 0;
  for (let i = 0; i < 10; i++) max = Math.max(max, det.update(face(pose)).score);
  const ok = expect === 'high' ? max >= THR * 1.3 : max < THR * 0.7;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(16)} 最高分 ${max.toFixed(2)}（應該${expect === 'high' ? '明顯超過' : '明顯低於'}門檻）`);
}

// ---- 反應速度：模擬每秒 30 次偵測，從開始挑眉到觸發要多久 ----
const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
const mixerStub = { ensure: () => ctxStub, play() {}, setMonitorVolume() {} };
const eng = new Engine(mixerStub);
eng.settings = defaultSettings();
let t = 0;
for (let i = 0; i < 30; i++) eng.onDetection(face(RELAX), (t += 33));
const raiseAt = t;
let firedAt = null;
for (let i = 0; i < 30 && firedAt === null; i++) {
  eng.onDetection(face(RAISE_L), (t += 33));
  if (eng.states[0].fired) firedAt = t;
}
const latency = firedAt === null ? null : firedAt - raiseAt;
const okLat = latency !== null && latency <= 350;
if (!okLat) fail++;
console.log(`\n${okLat ? '✓' : '✗'} 挑眉到觸發：${latency === null ? '沒觸發' : latency + 'ms'}（偵測每秒 30 次、預設維持 0.10 秒；目標 ≤ 350ms）`);

// 觸發後冷卻中不會連發
for (let i = 0; i < 30; i++) eng.onDetection(face(RAISE_L), (t += 33));
const once = eng.states[0].fired === 1;
if (!once) fail++;
console.log(`${once ? '✓' : '✗'} 一直挑著眉只觸發一次（已觸發 ${eng.states[0].fired} 次）`);

// ---- 手勢：合成一隻直立的手（手腕在下、手指朝上） ----
import pointingUp from '../src/detectors/pointing-up.js';
import shaka from '../src/detectors/shaka.js';
function hand(ext) { // ext: { thumb, index, middle, ring, pinky } true = 伸直
  const pts = new Float32Array(21 * 3);
  const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
  set(0, 0.5, 0.8);
  const cols = { index: [5, 0.44], middle: [9, 0.49], ring: [13, 0.54], pinky: [17, 0.58] };
  for (const [name, [mcp, x]] of Object.entries(cols)) {
    set(mcp, x, 0.62);
    set(mcp + 1, x, 0.55);
    if (ext[name]) { set(mcp + 2, x, 0.5); set(mcp + 3, x, 0.45); }
    else { set(mcp + 2, x, 0.6); set(mcp + 3, x, 0.66); } // 彎回來：指尖比第二關節更靠近手腕
  }
  set(1, 0.45, 0.75); set(2, 0.4, 0.7);
  if (ext.thumb) { set(3, 0.35, 0.66); set(4, 0.29, 0.62); } else { set(3, 0.44, 0.66); set(4, 0.47, 0.64); }
  return { pts, side: 'Right' };
}
const HANDS = {
  '食指朝上': { h: { index: true }, want: { pointingUp: 'high', shaka: 'low' } },
  '🤙': { h: { thumb: true, pinky: true }, want: { pointingUp: 'low', shaka: 'high' } },
  '張開手掌': { h: { thumb: true, index: true, middle: true, ring: true, pinky: true }, want: { pointingUp: 'low', shaka: 'low' } },
  '握拳': { h: {}, want: { pointingUp: 'low', shaka: 'low' } },
};
console.log('');
for (const [name, { h, want }] of Object.entries(HANDS)) {
  for (const [dn, d] of Object.entries({ pointingUp, shaka })) {
    const sc = d.create().update({ hands: [hand(h)], aspect: 1 }).score;
    const ok = want[dn] === 'high' ? sc >= 0.8 : sc < 0.3;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name.padEnd(6)} → ${dn.padEnd(10)} ${sc.toFixed(2)}（應該${want[dn] === 'high' ? '高' : '低'}）`);
  }
}

// ---- 閉嘴（抱頭閉嘴 → 飄起來）：閉著高、張嘴低，跟「抱頭張嘴」分開 ----
import mouthClosed from '../src/detectors/mouth-closed.js';
import mouthOpenD from '../src/detectors/mouth-open.js';
{
  const mc = mouthClosed.create({ closed: 0.08, open: 0.22 }), mo = mouthOpenD.create({ full: 0.5 });
  const f = (j) => ({ face: { blend: { jawOpen: j } } });
  for (const [j, want] of [[0.02, 'high'], [0.12, 'mid'], [0.35, 'low']]) {
    const c = mc.update(f(j)).score, o = mo.update(f(j)).score;
    const ok = want === 'high' ? c >= 0.99 && o < 0.6 : want === 'low' ? c === 0 && o >= 0.6 : c > 0 && c < 1;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} jawOpen ${j} → 閉嘴 ${c.toFixed(2)}、張嘴 ${o.toFixed(2)}（閉嘴應該${{ high: '高', mid: '中間', low: '0' }[want]}）`);
  }
}

// ---- 抱頭閉嘴（0.9.11 身體姿勢）：手藏頭後面要算；舉手、雙手比槍、單手點額頭不能算 ----
import handsBehindHead from '../src/detectors/hands-behind-head.js';
import handsNotInFront from '../src/detectors/hands-not-in-front.js';
{
  // 視訊鏡頭一般的取景（aspect 1 方便算）：臉長 0.24、肩寬 0.5
  const fc = () => { const pts = new Float32Array(478 * 3); const s = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
    s(10, 0.5, 0.2); s(152, 0.5, 0.44); s(234, 0.42, 0.32); s(454, 0.58, 0.32); return { pts, blend: { jawOpen: 0.02 }, aspect: 1 }; };
  const body = (el, wr) => { const P = new Float32Array(33 * 4); const s = (i, [x, y]) => { P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 3] = 1; };
    s(7, [0.42, 0.32]); s(8, [0.58, 0.32]); s(11, [0.25, 0.62]); s(12, [0.75, 0.62]);
    s(13, el[0]); s(14, el[1]); s(15, wr[0]); s(16, wr[1]); return { pts: P }; };
  const palm = (x, y) => { const pts = new Float32Array(21 * 3); for (const i of [0, 5, 9, 13, 17]) { pts[i * 3] = x; pts[i * 3 + 1] = y; } return { pts, side: 'Right' }; };
  const CASES = {
    '手藏在頭後面（看不到手）': [body([[0.18, 0.3], [0.82, 0.3]], [[0.4, 0.22], [0.6, 0.22]]), [], 'high'],
    '手藏頭後面、手指露在耳朵上方': [body([[0.18, 0.3], [0.82, 0.3]], [[0.4, 0.22], [0.6, 0.22]]), [palm(0.38, 0.22), palm(0.62, 0.22)], 'high'],
    '雙手舉高（手在頭兩側、離頭遠）': [body([[0.15, 0.35], [0.85, 0.35]], [[0.18, 0.12], [0.82, 0.12]]), [palm(0.18, 0.08), palm(0.82, 0.08)], 'low'],
    '雙手舉過頭頂': [body([[0.3, 0.25], [0.7, 0.25]], [[0.38, 0.0], [0.62, 0.0]]), [palm(0.4, -0.04), palm(0.6, -0.04)], 'low'],
    '雙手比槍（手肘放下、手在胸前）': [body([[0.2, 0.85], [0.8, 0.85]], [[0.4, 0.65], [0.6, 0.65]]), [palm(0.42, 0.58), palm(0.58, 0.58)], 'low'],
    '雙手比槍舉到臉前面': [body([[0.25, 0.7], [0.75, 0.7]], [[0.44, 0.36], [0.56, 0.36]]), [palm(0.45, 0.32), palm(0.55, 0.32)], 'low'],
    '單手點額頭（另一手放下）': [body([[0.2, 0.45], [0.8, 0.9]], [[0.45, 0.22], [0.75, 1.1]]), [palm(0.48, 0.2)], 'low'],
  };
  console.log('');
  for (const [name, [pose, hands, want]] of Object.entries(CASES)) {
    const fr = { face: fc(), pose, hands, aspect: 1 };
    const sc = Math.min(handsBehindHead.create().update(fr).score, handsNotInFront.create().update(fr).score);
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.4;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name} → 抱頭（身體）${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
}

// ---- 仰頭：鼻尖往眼睛靠近；張大嘴（下巴往下）不應該算仰頭 ----
import headTiltUp from '../src/detectors/head-tilt-up.js';
{
  const det = headTiltUp.create();
  for (let i = 0; i < 20; i++) det.update(face(RELAX));
  const tilt = (dy) => { const f = face(RELAX); f.face.pts[1 * 3 + 1] -= dy; return f; };
  const mouth = () => { const f = face(RELAX); f.face.pts[152 * 3 + 1] += 0.06; return f; };
  const up = det.update(tilt(0.05)).score, m = det.update(mouth()).score;
  const ok1 = up >= 1, ok2 = m < 0.3;
  if (!ok1) fail++; if (!ok2) fail++;
  console.log(`\n${ok1 ? '✓' : '✗'} 仰頭（鼻尖上移）分數 ${up.toFixed(2)}（應該高）`);
  console.log(`${ok2 ? '✓' : '✗'} 只張大嘴（下巴往下）仰頭分數 ${m.toFixed(2)}（應該低）`);
}

// ---- 出拳：握拳、而且拳頭夠大（靠近鏡頭） ----
import fistPunch from '../src/detectors/fist-punch.js';
{
  const scale = (hd, k) => { const q = new Float32Array(hd.pts); for (let i = 0; i < 21; i++) { q[i * 3] = 0.5 + (q[i * 3] - 0.5) * k; q[i * 3 + 1] = 0.7 + (q[i * 3 + 1] - 0.7) * k; } return { pts: q }; };
  const fr = (hd) => ({ ...face(RELAX), hands: [hd], aspect: 1 });
  const cases = [['拳頭靠近鏡頭', scale(hand({}), 3), 'high'], ['拳頭在胸前（小）', hand({}), 'low'], ['張開手掌靠近鏡頭', scale(hand({ thumb: true, index: true, middle: true, ring: true, pinky: true }), 3), 'low']];
  console.log('');
  for (const [n, hd, want] of cases) {
    const sc = fistPunch.create().update(fr(hd)).score;
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.3; if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${n.padEnd(10)} 出拳 ${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
}

// ---- 重疊：「食指朝上＋笑」跟「仰頭大笑」同時成立時，只放手勢那個 ----
{
  const all = (extra) => { const f = face({ blend: { jawOpen: 0.6, mouthSmileLeft: 0.7, mouthSmileRight: 0.7 } }); f.face.pts[1 * 3 + 1] -= extra; return f; };
  const run = (withHand) => {
    const e = new Engine(mixerStub); e.settings = defaultSettings();
    let t = 0;
    for (let i = 0; i < 30; i++) e.onDetection(face(RELAX), (t += 33));
    for (let i = 0; i < 40; i++) { const f = all(0.05); if (withHand) { f.hands = [hand({ index: true })]; f.aspect = 1; } e.onDetection(f, (t += 33)); }
    return Object.fromEntries(e.states.filter((x) => x.fired).map((x) => [x.r.id, x.fired]));
  };
  const a = run(true), b = run(false);
  const ok1 = a['monkey-point'] === 1 && !a['laugh-up'], ok2 = b['laugh-up'] === 1 && !b['monkey-point'];
  if (!ok1) fail++; if (!ok2) fail++;
  console.log(`\n${ok1 ? '✓' : '✗'} 食指朝上＋仰頭大笑 → 只放猴子（實際：${JSON.stringify(a)}）`);
  console.log(`${ok2 ? '✓' : '✗'} 沒有手、只仰頭大笑 → 放大笑（實際：${JSON.stringify(b)}）`);
}

// ---- 響指：捏住 → 聽到「啪」才算；消失 → 隱形 → 再彈一次回來 ----
{
  const pinchHand = () => { const hd = hand({ index: true }); hd.pts[4 * 3] = 0.485; hd.pts[4 * 3 + 1] = 0.665; return hd; };
  const afterHand = () => hand({ thumb: true, index: true });
  const fr = (hd) => { const f = face(RELAX); f.hands = hd ? [hd] : []; f.aspect = 1; return f; };
  const make = () => { const e = new Engine({ ...mixerStub, clicks: { lastAt: -1e9, count: 0 } }); e.settings = defaultSettings(); return e; };
  const snapOnce = (e, t, { pinch = true, click = true } = {}) => {
    for (let i = 0; i < 8; i++) e.onDetection(fr(pinch ? pinchHand() : afterHand()), (t += 66));
    if (click) e.mixer.clicks.lastAt = t + 20;
    for (let i = 0; i < 6; i++) e.onDetection(fr(afterHand()), (t += 66));
    return t;
  };
  const sv = (e) => e.states.find((x) => x.r.id === 'snap-vanish');
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  console.log('');
  {
    const e = make(); let t = 0;
    for (let i = 0; i < 20; i++) e.onDetection(fr(null), (t += 33));
    t = snapOnce(e, t);
    check(sv(e).fired === 1 && e.vanishPhase() === 'out', `捏住＋啪 → 開始消失（觸發 ${sv(e).fired} 次，階段 ${e.vanishPhase()}）`);
    const others = e.states.filter((x) => x.fired && x.r.id !== 'snap-vanish').map((x) => x.r.id);
    check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
    t += 5000; e.hasActive(t);
    check(e.vanishPhase() === 'gone', `消失完 → 一直隱形（${e.vanishPhase()}）`);
    t += 10000; e.hasActive(t);
    // 隱形中其他反應不能觸發
    for (let i = 0; i < 30; i++) e.onDetection(fr(hand({ thumb: true, pinky: true })), (t += 33));
    check(!e.states.find((x) => x.r.id === 'shaka-cat').fired && e.vanishPhase() === 'gone', '隱形中比 🤙 不會觸發別的');
    t = snapOnce(e, t);
    check(sv(e).fired === 2 && e.vanishPhase() === 'in', `再彈一次 → 回來（階段 ${e.vanishPhase()}）`);
    t += 5000; e.hasActive(t);
    check(e.vanishPhase() === null, '回來後恢復正常');
  }
  {
    const e = make(); let t = 0;
    t = snapOnce(e, t, { pinch: false });
    check(!sv(e).fired, '只有「啪」沒有捏（例如拍手）→ 不觸發');
    t += 3000;
    t = snapOnce(e, t, { click: false });
    check(!sv(e).fired, '只有捏、沒聽到「啪」→ 不觸發');
  }
  {
    const e = make(); e.settings.reactions['snap-vanish'].needSound = false; let t = 0;
    t = snapOnce(e, t, { click: false });
    check(sv(e).fired === 1, '關掉「要聽到聲音」：捏住再彈開 → 觸發');
  }
}

// ---- 瞬間移動：兩指點額頭 → 消失；手放著不會馬上回來；放下再點 → 回來 ----
{
  // 把整隻手平移，讓食指＋中指尖的中點落在 (x, y)
  const moveTo = (hd, x, y) => {
    const p = hd.pts, cx = (p[8 * 3] + p[12 * 3]) / 2, cy = (p[8 * 3 + 1] + p[12 * 3 + 1]) / 2;
    for (let i = 0; i < 21; i++) { p[i * 3] += x - cx; p[i * 3 + 1] += y - cy; }
    return hd;
  };
  const two = (x, y) => moveTo(hand({ index: true, middle: true }), x, y);
  const fr = (hd) => { const f = face(RELAX); f.hands = hd ? [hd] : []; f.aspect = 1; return f; };
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  const score = (hd) => twoFingersForehead.create().update(fr(hd), 0).score;
  console.log('');
  check(score(two(0.5, 0.27)) >= 0.8, `兩指點額頭中間 → 高（${score(two(0.5, 0.27)).toFixed(2)}）`);
  check(score(two(0.6, 0.3)) >= 0.8, `兩指點額頭偏一邊 → 高（${score(two(0.6, 0.3)).toFixed(2)}）`);
  check(score(two(0.5, 0.7)) < 0.3, `兩指在下巴旁 → 低（${score(two(0.5, 0.7)).toFixed(2)}）`);
  check(score(moveTo(hand({ index: true }), 0.5, 0.27)) < 0.3, `只有食指點額頭 → 低`);
  check(score(moveTo(hand({ index: true, middle: true, ring: true, pinky: true }), 0.5, 0.27)) < 0.3, `整隻手張開放額頭 → 低`);

  const e = new Engine(mixerStub); e.settings = defaultSettings();
  const tv = () => e.states.find((x) => x.r.id === 'teleport-vanish');
  let t = 0;
  for (let i = 0; i < 10; i++) e.onDetection(fr(null), (t += 33));
  for (let i = 0; i < 15; i++) e.onDetection(fr(two(0.5, 0.27)), (t += 33));
  check(tv().fired === 1 && e.vanishPhase() === 'out', `點額頭 → 開始消失（階段 ${e.vanishPhase()}）`);
  const others = e.states.filter((x) => x.fired && x.r.id !== 'teleport-vanish').map((x) => x.r.id);
  check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
  for (let i = 0; i < 90; i++) { e.onDetection(fr(two(0.5, 0.27)), (t += 33)); e.hasActive(t); }
  check(tv().fired === 1 && e.vanishPhase() === 'gone', `手一直放著 → 保持隱形，不會自己回來（${e.vanishPhase()}）`);
  for (let i = 0; i < 10; i++) e.onDetection(fr(null), (t += 33));
  for (let i = 0; i < 15; i++) e.onDetection(fr(two(0.5, 0.27)), (t += 33));
  check(tv().fired === 2 && e.vanishPhase() === 'in', `放下再點一次 → 回來（階段 ${e.vanishPhase()}）`);
}

// ---- 龜派氣功（0.7.0）：集氣姿勢、往前推發射、手放開取消 ----
{
  const { default: kame } = await import('../src/detectors/kamehameha.js');
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  // 合成一隻手：手腕 (wx,wy)，手指朝 ang 方向（弧度，0＝右、-π/2＝上），手掌長 L，寬度比 wr（側著＝小）
  const mkHand = (wx, wy, ang, L, wr, open = true) => {
    const pts = new Float32Array(21 * 3);
    const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux;
    const set = (i, a, b) => { pts[i * 3] = wx + ux * a + px * b; pts[i * 3 + 1] = wy + uy * a + py * b; };
    set(0, 0, 0);
    [[5, 0.5], [9, 0.17], [13, -0.17], [17, -0.5]].forEach(([m, off], f) => {
      const b = off * wr * L;
      set(m, L, b);
      if (open) { set(m + 1, L * 1.4, b); set(m + 2, L * 1.65, b); set(m + 3, L * 1.9, b); }
      else { set(m + 1, L * 1.2, b); set(m + 2, L * 0.95, b); set(m + 3, L * 0.8, b); }
    });
    for (let i = 1; i <= 4; i++) set(i, L * 0.3 * i, 0.4 * L);
    return { pts };
  };
  const bowl = (cx, cy, L = 0.1, k = 1) => [mkHand(cx - 0.02 * k, cy, -Math.PI / 2 - 0.45, L * k, 0.35), mkHand(cx + 0.02 * k, cy, -Math.PI / 2 + 0.45, L * k, 0.35)];
  // 捧球：上面那隻手從右邊伸過來、手指朝左（掌心朝下）；下面那隻手腕在下、手指朝上（掌心朝上）
  const hold = (cx, cy, L = 0.1) => [mkHand(cx + 0.12, cy - 0.12, Math.PI, L, 0.6), mkHand(cx - 0.02, cy + 0.2, -Math.PI / 2, L, 0.6)];
  const fr = (hs) => ({ hands: hs, aspect: 1 });
  const best = (hs, n = 6) => { const d = kame.create(); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, d.update(fr(hs), i * 66).score); return m; };
  check(best(hold(0.5, 0.5)) >= 0.75, `上下捧球（畫面中間）集氣分數高（${best(hold(0.5, 0.5)).toFixed(2)}）`);
  check(best(hold(0.25, 0.4)) >= 0.75, `上下捧球（畫面左邊）也算（${best(hold(0.25, 0.4)).toFixed(2)}）`);
  check(best(bowl(0.5, 0.6)) < 0.2, `手腕靠攏碗狀（發射姿勢）不算集氣（${best(bowl(0.5, 0.6)).toFixed(2)}）`);
  check(best([hold(0.5, 0.5)[0]]) < 0.2, `只有一隻手 → 低（${best([hold(0.5, 0.5)[0]]).toFixed(2)}）`);
  const apart = [mkHand(0.3, 0.6, -Math.PI / 2, 0.1, 0.8), mkHand(0.7, 0.6, -Math.PI / 2, 0.1, 0.8)];
  check(best(apart) < 0.2, `兩手張開左右分很遠 → 低（${best(apart).toFixed(2)}）`);
  const fists = [mkHand(0.62, 0.38, Math.PI, 0.1, 0.6, false), mkHand(0.48, 0.7, -Math.PI / 2, 0.1, 0.6, false)];
  check(best(fists) < 0.2, `上下兩個拳頭 → 低（${best(fists).toFixed(2)}）`);
  {
    const d = kame.create(); let t = 0, push = false, ball = null;
    for (let i = 0; i < 20; i++) ball = d.update(fr(hold(0.5, 0.5)), (t += 66)).info.ball;
    check(ball && ball.r > 0.03 && ball.r < 0.15, `能量球在兩掌之間（${ball?.x.toFixed(2)}, ${ball?.y.toFixed(2)}，半徑 ${ball?.r.toFixed(3)}）`);
    d.update(fr(apart.slice(0, 1)), (t += 66)); // 換手勢途中
    for (let i = 0; i < 3; i++) push ||= d.update(fr(bowl(0.5, 0.55)), (t += 66)).info.push;
    check(push, '集氣後換成手腕靠攏碗狀 → 發射');
    // 發射方向：碗口朝上 → 往上；碗口朝鏡頭（看起來很短）→ 往螢幕
    const aimOf = (hs) => { const d = kame.create(); let t = 0, aim = null; for (let i = 0; i < 10; i++) d.update(fr(hold(0.5, 0.5)), (t += 66)); for (let i = 0; i < 3; i++) { const r = d.update(fr(hs), (t += 66)).info; if (r.push) aim = r.aim; } return aim; };
    const up = aimOf(bowl(0.5, 0.55));
    check(up && up.k > 0.9 && up.dy < -0.9, `碗口朝上 → 往上發射（k ${up?.k.toFixed(2)}、dy ${up?.dy.toFixed(2)}）`);
    const toScreen = aimOf(bowl(0.5, 0.55, 0.035)); // 手指朝鏡頭：指尖離手腕看起來只有集氣時手掌的 0.6 倍左右
    check(toScreen && toScreen.k < 0.2, `碗口朝鏡頭（手指看起來很短）→ 往螢幕中央（k ${toScreen?.k.toFixed(2)}）`);
    const left = aimOf([mkHand(0.52, 0.55, Math.PI - 0.45, 0.1, 0.35), mkHand(0.52, 0.59, Math.PI + 0.45, 0.1, 0.35)]);
    check(left && left.k > 0.9 && left.dx < -0.9, `碗口朝左 → 往左發射（k ${left?.k.toFixed(2)}、dx ${left?.dx.toFixed(2)}）`);
    { // 剛打開一點點（指尖只比手腕開一點）就要發射
      const d = kame.create(); let t = 0, p = false;
      for (let i = 0; i < 10; i++) d.update(fr(hold(0.5, 0.5)), (t += 66));
      p = d.update(fr([mkHand(0.49, 0.55, -Math.PI / 2 - 0.2, 0.1, 0.35), mkHand(0.51, 0.55, -Math.PI / 2 + 0.2, 0.1, 0.35)]), (t += 66)).info.push;
      check(p, '集氣後手腕靠攏、手只打開一點點 → 第一次看到就發射');
    }
    const opp = aimOf([mkHand(0.5, 0.55, -Math.PI / 2, 0.12, 0.7), mkHand(0.5, 0.58, Math.PI / 2, 0.12, 0.7)]);
    check(opp && opp.k < 0.2, `手腕疊著、一手朝上一手朝下張開 → 往鏡頭（k ${opp?.k.toFixed(2)}）`);
    const one = aimOf([mkHand(0.6, 0.7, -Math.PI / 2, 0.14, 0.72)]);
    check(one && one.k === 0, `另一隻手被擋住、只看到一隻手掌整個張開朝鏡頭 → 往鏡頭發射（${one ? 'k ' + one.k : '沒發射'}）`);
    { const d = kame.create(); let p = false; for (let i = 0; i < 10; i++) p ||= d.update(fr([mkHand(0.6, 0.7, -Math.PI / 2, 0.14, 0.72)]), i * 66).info.push;
      check(!p, '沒集氣、單手張開 → 不會發射'); }
    const d2 = kame.create(); let p2 = false;
    for (let i = 0; i < 10; i++) p2 ||= d2.update(fr(bowl(0.5, 0.6)), i * 66).info.push;
    check(!p2, '沒集氣直接做發射姿勢 → 不會發射');
  }
  // 引擎：集氣 → 推 → 發射；集氣 → 手放開 → 縮小取消
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  const played = [];
  const mixer = { ensure: () => ctxStub, play(b) { const s = { stopped: false, stop() { this.stopped = true; } }; if (b) played.push(s); return s; }, setMonitorVolume() {} };
  const run = (after) => {
    const e = new Engine(mixer); e.settings = defaultSettings();
    const k = () => e.states.find((x) => x.r.id === 'kamehameha');
    let t = 0;
    for (let i = 0; i < 5; i++) e.onDetection(fr([]), (t += 66));
    for (let i = 0; i < 30; i++) { e.onDetection(fr(hold(0.5, 0.5)), (t += 66)); e.hasActive(t); }
    const ph1 = e.active[0]?.phase;
    after(e, () => (t += 66));
    return { e, k: k(), ph1 };
  };
  {
    const { e, k, ph1 } = run((e, tick) => { for (let i = 0; i < 4; i++) { const t = tick(); e.onDetection(fr(bowl(0.5, 0.55)), t); e.hasActive(t); } });
    check(ph1 === 'charge' && k.fired === 1, `上下捧球維持 → 開始集氣（${ph1}）`);
    const a = e.active[0];
    check(a?.phase === 'fire' && a.state.chargedMs > 1500, `換成手腕靠攏往前推 → 發射（${a?.phase}，集氣 ${Math.round(a?.state.chargedMs || 0)}ms）`);
    check(played[0]?.stopped, '發射時停掉集氣音效');
    const others = e.states.filter((x) => x.fired && x.r.id !== 'kamehameha').map((x) => x.r.id);
    check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
  }
  {
    const { e } = run((e, tick) => { for (let i = 0; i < 15; i++) { const t = tick(); e.onDetection(fr(apart), t); e.hasActive(t); } });
    check(e.active[0]?.phase === 'cancel', `沒推、手放開 → 縮小取消（${e.active[0]?.phase}）`);
  }
}

// ---- 三檔（0.8.0）：拇指放嘴巴吹氣 → 拇指離開 → 拳頭變大；沒吹夠就放掉 → 取消 ----
{
  const { default: tb } = await import('../src/detectors/thumb-blow.js');
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  const mkFace = () => { const f = face().face; const set = (i, x, y) => { f.pts[i * 3] = x; f.pts[i * 3 + 1] = y; };
    set(13, 0.5, 0.685); set(14, 0.5, 0.7); set(205, 0.4, 0.63); set(425, 0.6, 0.63); return f; };
  const moved = (ext, dx, dy) => { const h0 = hand(ext); for (let i = 0; i < 21; i++) { h0.pts[i * 3] += dx; h0.pts[i * 3 + 1] += dy; } return h0; };
  const atMouth = (ext = {}) => moved(ext, 0.5 - 0.47, 0.69 - 0.64); // 拇指尖（4）移到嘴巴
  const fr = (hands) => ({ face: mkFace(), hands, aspect: 1 });
  const sc = (hs) => tb.create().update(fr(hs), 0).score;
  const s1 = sc([atMouth()]), s2 = sc([moved({}, 0.03, 0.4)]), s3 = sc([atMouth({ index: true, middle: true, ring: true, pinky: true })]);
  check(s1 >= 0.7, `握拳、拇指放嘴巴 → 高（${s1.toFixed(2)}）`);
  check(s2 < 0.3, `握拳但離嘴巴很遠 → 低（${s2.toFixed(2)}）`);
  check(s3 < 0.3, `手張開放嘴巴 → 低（${s3.toFixed(2)}）`);
  const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
  const played = [];
  const mixer = { ensure: () => ctxStub, play(b) { const s = { stopped: false, stop() { this.stopped = true; } }; if (b) played.push(s); return s; }, setMonitorVolume() {} };
  const run = (blowN) => {
    const e = new Engine(mixer); e.settings = defaultSettings();
    let t = 0;
    for (let i = 0; i < 3; i++) e.onDetection(fr([]), (t += 66));
    for (let i = 0; i < blowN; i++) { e.onDetection(fr([atMouth()]), (t += 66)); e.hasActive(t); }
    const ph1 = e.active[0]?.phase;
    for (let i = 0; i < 15; i++) { e.onDetection(fr([moved({}, 0.15, 0.15)]), (t += 66)); e.hasActive(t); }
    return { e, ph1, k: e.states.find((x) => x.r.id === 'gear-third') };
  };
  {
    played.length = 0;
    const { e, ph1, k } = run(25);
    check(ph1 === 'charge' && k.fired === 1, `拇指放嘴巴維持 → 開始吹氣（${ph1}）`);
    check(e.active[0]?.phase === 'fire' && e.active[0].live?.ball, `吹夠久、拇指離開 → 拳頭變大，而且跟著手（${e.active[0]?.phase}）`);
    check(played[0]?.stopped, '變大時停掉吹氣音效');
    const others = e.states.filter((x) => x.fired && x.r.id !== 'gear-third').map((x) => x.r.id);
    check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
  }
  {
    const { e } = run(7);
    check(e.active[0]?.phase === 'cancel', `吹太短就放掉 → 取消（${e.active[0]?.phase}）`);
  }
}

// ---- 異世界之框：拇指食指互碰 → 拉開 → 框跟著手；捏起來 → 結束 ----
{
  console.log('\n異世界之框');
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  // 一隻手：手腕在下面，食指尖、拇指尖指向中間。side -1＝畫面左邊的手，+1＝右邊；open＝拉開多少
  const fhand = (side, open, pinch = false) => {
    const pts = new Float32Array(21 * 3);
    const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
    const cx = 0.5 + side * (0.12 + open);
    set(0, cx + side * 0.06, 0.75); set(9, cx + side * 0.02, 0.6); set(5, cx, 0.6);
    set(6, cx - side * 0.04, 0.53);
    const ix = cx - side * 0.1, iy = 0.47 - open * 0.3;
    set(8, ix, iy);
    set(4, pinch ? ix + side * 0.01 : cx - side * 0.1, pinch ? iy + 0.01 : 0.6 + open * 0.3);
    return { pts };
  };
  const fr = (open, pinch) => ({ hands: [fhand(-1, open, pinch), fhand(1, open, pinch)], aspect: 1 });
  const run = (seq) => {
    const e = new Engine(mixerStub); e.settings = defaultSettings();
    let t = 0;
    for (const [open, pinch, n] of seq) for (let i = 0; i < n; i++) { e.onDetection(fr(open, pinch), (t += 66)); e.hasActive(t); }
    return e;
  };
  {
    const e = run([[-0.02, false, 4], [0.05, false, 4], [0.15, false, 6]]);
    const a = e.active.find((x) => x.st.r.id === 'finger-frame');
    check(a?.phase === 'charge' && a.live?.quad, `互碰後拉開 → 出現框，而且跟著手（${a?.phase}）`);
    const others = e.states.filter((x) => x.fired && x.r.id !== 'finger-frame').map((x) => x.r.id);
    check(!others.length, `沒有順便觸發別的反應（${others.join('、') || '無'}）`);
  }
  {
    const e = run([[0.15, false, 10]]);
    check(!e.active.length, '沒有先互碰、直接張開 → 不出現');
  }
  {
    const e = run([[-0.02, false, 4], [0.15, false, 6], [0.15, true, 8]]);
    const a = e.active.find((x) => x.st.r.id === 'finger-frame');
    check(!a || a.phase === 'cancel', `拇指捏食指 → 框消失（${a?.phase || '已結束'}）`);
  }
}

// ---- 自己放的音效不能被當成「啪」（0.6.3：瞬間移動的聲音觸發了響指） ----
{
  const { AudioMixer } = await import('../src/page/audio-mixer.js');
  const m = new AudioMixer();
  const click = { getFloatTimeDomainData(b) { b.fill(0.001); b[500] = 0.5; } };
  m.analysers = [click];
  m.ctx = { state: 'running', createBufferSource: () => ({ connect() {}, start() {} }), createGain: () => ({ gain: {}, connect() {} }) }; m.monitor = {};
  const buf = { duration: 0.7, sampleRate: 48000, getChannelData: () => { const d = new Float32Array(100); d[0] = 1; return d; } };
  m.play(buf);
  m._pollClicks();
  const during = m.clicks.count;
  m._selfUntil = 0; m._pollClicks();
  const ok = during === 0 && m.clicks.count === 1;
  if (!ok) fail++;
  console.log(`\n${ok ? '✓' : '✗'} 自己的音效播放中不算「啪」（播放中 ${during} 次、播完 ${m.clicks.count} 次）`);
}


// ---- 雙手交疊手背朝上（0.9.17）：手背＋伸直高；手心、握拳、兩手分開低；身體看手腕靠攏 ----
import handsOverlapBack from '../src/detectors/hands-overlap-back.js';
import wristsTogether from '../src/detectors/wrists-together.js';
{
  // 一隻手：手腕 (x,y)，手指朝 ang 方向；crossSign＝外積正負（真正的右手 label 'Left'：+＝手背）
  const hnd = (x, y, ang, crossSign, label, fist = false) => {
    const pts = new Float32Array(21 * 3);
    const d = [Math.cos(ang), Math.sin(ang)], n = [d[1] * crossSign, -d[0] * crossSign];
    const set = (i, along, side) => { pts[i * 3] = x + d[0] * along + n[0] * side; pts[i * 3 + 1] = y + d[1] * along + n[1] * side; };
    set(0, 0, 0);
    const cols = { 5: 0.04, 9: 0.013, 13: -0.013, 17: -0.04 };
    for (const [m, sd] of Object.entries(cols)) { const k = +m; set(k, 0.1, sd); set(k + 1, 0.14, sd); set(k + 2, fist ? 0.1 : 0.17, sd); set(k + 3, fist ? 0.07 : 0.2, sd); }
    set(1, 0.03, 0.05); set(2, 0.05, 0.07); set(3, 0.07, 0.08); set(4, 0.09, 0.09);
    return { pts, side: label };
  };
  const D = handsOverlapBack.create();
  const C = {
    '右手手背（只看到一隻）': [{ hands: [hnd(0.5, 0.7, 0, 1, 'Left')] }, {}, 'high'],
    '左手手背（只看到一隻）': [{ hands: [hnd(0.5, 0.7, Math.PI, -1, 'Right')] }, {}, 'high'],
    '右手手心': [{ hands: [hnd(0.5, 0.7, 0, -1, 'Left')] }, {}, 'low'],
    '手背但握拳': [{ hands: [hnd(0.5, 0.7, 0, 1, 'Left', true)] }, {}, 'low'],
    '兩手疊在一起（手背）': [{ hands: [hnd(0.45, 0.7, 0, 1, 'Left'), hnd(0.58, 0.72, Math.PI, -1, 'Right')] }, {}, 'high'],
    '兩手分開（手背）': [{ hands: [hnd(0.2, 0.7, 0, 1, 'Left'), hnd(0.85, 0.7, Math.PI, -1, 'Right')] }, {}, 'low'],
    '手心但關掉看手背': [{ hands: [hnd(0.5, 0.7, 0, -1, 'Left')] }, { needBack: false }, 'high'],
  };
  for (const [name, [fr, cfg, want]] of Object.entries(C)) {
    const sc = D.update({ aspect: 1, ...fr }, 0, cfg).score;
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.3;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name.padEnd(14)} → 交疊手背 ${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
  const body = (w1, w2) => { const P = new Float32Array(33 * 4); const s = (i, [x, y]) => { P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 3] = 0.9; };
    s(0, [0.5, 0.35]); s(11, [0.25, 0.62]); s(12, [0.75, 0.62]); s(15, w1); s(16, w2); return { pose: { pts: P }, aspect: 1 }; };
  const W = wristsTogether.create();
  for (const [name, fr, want] of [
    ['手腕靠在胸前', body([0.46, 0.85], [0.56, 0.86]), 'high'],
    ['手腕分開', body([0.25, 0.9], [0.75, 0.9]), 'low'],
    ['手腕靠在一起但在頭上', body([0.47, 0.1], [0.53, 0.1]), 'low'],
  ]) {
    const sc = W.update(fr).score;
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.3;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name.padEnd(12)} → 手腕靠攏 ${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
}

// ---- 金屬爪（0.10.0）：握拳往下甩一下＝伸出，再甩一下＝收回 ----
import clawFlick from '../src/detectors/claw-flick.js';
{
  const C = clawFlick.create();
  const at = (h, dy) => { const pts = Float32Array.from(h.pts); for (let i = 0; i < 21; i++) pts[i * 3 + 1] += dy; return { pts, side: h.side }; };
  const FIST = hand({}), OPEN = hand({ thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 });
  const run = (h, seq, t0) => { let r; for (const [dt, dy] of seq) r = C.update({ aspect: 1, hands: [at(h, dy)] }, t0 + dt); return r; };
  const FLICK = [[0, -0.1], [70, -0.06], [140, 0.02], [210, 0.08]]; // 0.21 秒往下 0.18（1 個手掌長）
  const cases = [];
  let r = run(OPEN, FLICK, 0); cases.push(['手張開往下甩', r.score, 'low']);
  C.reset();
  r = run(FIST, [[0, 0], [400, 0.02], [800, 0.04], [1200, 0.06]], 1000); cases.push(['握拳慢慢往下移', r.score, 'low']);
  r = run(FIST, [[0, -0.1], [100, 0.05], [200, -0.08], [270, 0.1]], 2400); cases.push(['握拳晃動中往下甩（沒停住）', r.score, 'low']);
  r = run(FIST, [[0, -0.1], [66, -0.1], [132, -0.1], [198, -0.1], [264, -0.1], ...FLICK.map(([t, y]) => [t + 330, y])], 3000);
  cases.push(['停住再往下甩 → 伸出', r.score, 'high']);
  r = run(FIST, [[0, 0.08], [500, 0.08]], 3300); cases.push(['伸出後拳頭停著（還在）', r.score, 'high']);
  // 揮爪：一直上下左右揮（沒有停住），不能收回
  const swingSeq = []; for (let k = 0; k < 30; k++) swingSeq.push([k * 66, 0.12 * Math.sin(k * 1.3) + 0.05 * Math.cos(k * 2.1)]);
  r = run(FIST, swingSeq, 4000); cases.push(['揮來揮去（不收回）', r.score, 'high']);
  // 停住後往下甩，但沒有彈回（手放下）→ 不收回
  r = run(FIST, [[0, 0], [66, 0], [132, 0], [198, 0], [264, 0], [330, 0], [396, 0.1], [462, 0.22], [528, 0.24], [594, 0.25], [660, 0.25], [900, 0.25]], 7000);
  cases.push(['停住→甩下不彈回（不收回）', r.score, 'high']);
  // 真正的收回：停住 0.3 秒 → 0.2 秒內往下 1.2 掌 → 彈回原位
  r = run(FIST, [[0, 0], [66, 0], [132, 0.003], [198, 0], [264, 0.002], [330, 0], [396, 0.1], [462, 0.21], [528, 0.15], [594, 0.06], [660, 0.02]], 9000);
  cases.push(['停住→甩下→彈回 → 收回', r.score, 'low']);
  cases.push(['收回時有 push', r.info.push ? 1 : 0, 'high']);
  // 再伸出一次，然後用比較隨便的收回：只停 0.17 秒、有點晃、甩一下（中間一格抓不到）、只回升 4 成
  run(FIST, [[0, 0], [66, 0], [132, 0], [198, 0], [264, 0], [330, 0.09], [396, 0.2]], 10500);
  r = run(FIST, [[0, 0.2], [66, 0.21], [132, 0.19], [198, 0.2], [330, 0.36], [460, 0.29]], 11800);
  cases.push(['隨便一點的收回 → 收回', r.score, 'low']);
  cases.push(['收回時有 push', r.info.push ? 1 : 0, 'high']);
  for (const [name, sc, want] of cases) {
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.3;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name.padEnd(14)} → 金屬爪 ${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
}


// ---- 0.10.5 真人照片的關鍵點：吹泡泡 OK、雙手交疊（手指疊、手腕分開，手部模型把左右標反）----
import okBubble from '../src/detectors/ok-bubble.js';
{
  const OKH = [0.749,0.796,0,0.674,0.786,-0.013,0.611,0.75,-0.022,0.564,0.712,-0.036,0.546,0.66,-0.047,0.637,0.619,0.013,0.593,0.568,-0.017,0.569,0.597,-0.042,0.563,0.635,-0.054,0.664,0.583,0.006,0.622,0.499,-0.006,0.591,0.453,-0.016,0.564,0.411,-0.023,0.703,0.567,-0.009,0.679,0.489,-0.026,0.656,0.437,-0.036,0.636,0.396,-0.04,0.747,0.571,-0.026,0.757,0.496,-0.042,0.767,0.442,-0.047,0.776,0.394,-0.047];
  const FLAT = [0.28,0.999,0,0.33,0.937,0,0.401,0.899,-0.016,0.466,0.904,-0.033,0.517,0.919,-0.05,0.416,0.859,-0.047,0.52,0.856,-0.074,0.575,0.874,-0.086,0.612,0.892,-0.091,0.402,0.893,-0.063,0.522,0.886,-0.089,0.59,0.902,-0.096,0.638,0.918,-0.099,0.39,0.944,-0.077,0.503,0.945,-0.098,0.572,0.964,-0.102,0.62,0.98,-0.104,0.38,1.008,-0.09,0.466,1.022,-0.104,0.515,1.037,-0.103,0.549,1.048,-0.1];
  const H = (arr, side) => ({ pts: Float32Array.from(arr), side });
  const mirror = (arr) => arr.map((v, i) => (i % 3 === 0 ? 2 * arr[0] - v : v)); // 以手腕為軸左右翻＝同一隻手改成手心朝鏡頭
  const pose = new Float32Array(33 * 4);
  const setP = (i, x, y, v = 1) => { pose[i * 4] = x; pose[i * 4 + 1] = y; pose[i * 4 + 3] = v; };
  setP(0, 0.47, 0.6); setP(11, 0.72, 0.92); setP(12, 0.23, 0.89); setP(15, 0.69, 1.09, 0.72); setP(16, 0.38, 1.01, 0.87);
  const cases = [
    ['吹泡泡 OK 照片', okBubble, { hands: [H(OKH, 'Right')], aspect: 0.75 }, 'high'],
    ['吹泡泡 手掌伸直', okBubble, { hands: [H(FLAT, 'Right')], aspect: 0.75 }, 'low'],
    ['交疊照片（標籤反）', handsOverlapBack, { hands: [H(FLAT, 'Right')], pose: { pts: pose }, aspect: 0.75 }, 'high'],
    ['交疊但手心朝鏡頭', handsOverlapBack, { hands: [H(mirror(FLAT), 'Right')], pose: { pts: pose }, aspect: 0.75 }, 'low'],
  ];
  for (const [name, det, fr, want] of cases) {
    const d = det.create({});
    const sc = d.update(fr, 1000).score;
    const ok = want === 'high' ? sc >= 0.8 : sc < 0.3;
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name.padEnd(12)} → ${sc.toFixed(2)}（應該${want === 'high' ? '高' : '低'}）`);
  }
}

// 維持時間與自訂手勢回歸測試。只替換分數輸入，保留引擎的計時與選擇邏輯。
import { buildTemplate, match } from '../src/lib/pose-features.js';
{
  const check = (ok, text) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${text}`); };
  const e = new Engine(mixerStub);
  e.settings = defaultSettings();
  const find = (id) => e.states.find((st) => st.r.id === id);
  const ya = find('fireworks'), brow = find('rock-eyebrow');
  check(e.holdFor(brow) === 100, '挑眉採用個別時間');
  e.settings.holdMs = 500;
  check(e.holdFor(ya) === 2000, '全域 2 倍延長 YA 至 2 秒');
  e.settings.holdMs = 250;
  ya.score = 1; ya.thr = 0.6;
  e.settings.reactions.fireworks.enabled = false;
  check(e.holdFor(brow) === 100, '已停用的手勢不延遲挑眉');
  e.settings.reactions.fireworks.enabled = true;
  check(e.holdFor(brow) === 300, '啟用中的手勢仍可優先');
  e.states = [ya];
  ya.det.update = () => ({ score: 1 });
  const hits = [];
  e.fire = (_, t) => hits.push(t);
  const tick = (t) => e.onDetection({}, t);
  for (let t = 0; t < 1000; t += 50) tick(t);
  check(!hits.length, '雙手 YA 不提早觸發');
  tick(1000);
  check(hits.length === 1 && hits[0] === 1000, '雙手 YA 滿一秒觸發');
  hits.length = 0;
  ya.aboveSince = null;
  tick(2000); tick(3200);
  check(!hits.length && ya.hold === 0, '跨越長時間斷訊重新計時');
  for (let t = 3300; t <= 4200; t += 100) tick(t);
  check(hits.length === 1 && hits[0] === 4200, '斷訊後重新維持一秒可觸發');
  e.settings.reactions.fireworks.enabled = false;
  tick(4300);
  check(ya.score === 0 && ya.hold === 0, '停用後不累積分數或進度');
  e.settings.reactions.fireworks.enabled = true;
  tick(4400);
  check(hits.length === 1 && ya.hold === 0, '重新啟用從零開始');
  ya.event = true;
  tick(5000);
  check(hits.at(-1) === 5000 && ya.hold === 1, '瞬間事件不等待且進度有效');

  const sample = (pos) => ({ hands: [{ shape: Array(42).fill(0), ang: 0, pos }] });
  const record = (valid) => buildTemplate(
    Array.from({ length: 30 }, (_, i) => sample(i < valid ? [0, 0] : null)),
    Array(30).fill(sample([2, 0]))
  ).tpl;
  check(match(record(30), sample(null)).score === 0, '需要位置時丟失臉部不能判為相符');
  check(match(record(29), sample([2, 0])).score === 0, '錄製漏一格仍排除錯誤位置');
  check(match(record(24), sample([0, 0])).score === 1 && !!record(24).hands[0].pos, '八成位置有效仍保留位置');
  check(!record(23).hands[0].pos && match(record(0), sample(null)).score === 1, '位置不足時仍可學習純手形');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
