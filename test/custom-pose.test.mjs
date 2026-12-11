// 0.12.0 自訂動作：錄製→模板→比對（合成關鍵點）
// 用法：node test/custom-pose.test.mjs
import { extract, buildTemplate, match } from '../src/lib/pose-features.js';

let fail = 0, seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const check = (name, v, expect) => {
  const ok = expect === 'high' ? v >= 0.6 : v < 0.35;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(26)} ${v.toFixed(2)}（應該${expect === 'high' ? '高' : '低'}）`);
};

// 手：手腕在 (x,y)，大小 s，角度 rot；ext＝[拇指, 食指, 中指, 無名指, 小指] 伸直與否
function hand(x, y, s, rot, ext, noise = 0.004) {
  const pts = new Float32Array(21 * 3);
  const c = Math.cos(rot), sn = Math.sin(rot);
  const set = (i, u, v) => { // u：往手指方向（上），v：往右
    const px = v * s, py = -u * s;
    pts[i * 3] = x + px * c - py * sn + rnd() * noise; pts[i * 3 + 1] = y + px * sn + py * c + rnd() * noise;
  };
  set(0, 0, 0);
  const bases = [[0.3, -0.35], [0.9, -0.25], [1, 0], [0.95, 0.22], [0.85, 0.4]];
  // 拇指
  set(1, 0.15, -0.25); set(2, bases[0][0], bases[0][1]);
  if (ext[0]) { set(3, 0.75, -0.5); set(4, 1.1, -0.55); } else { set(3, 0.55, -0.15); set(4, 0.6, 0.05); }
  for (let f = 1; f < 5; f++) {
    const [u, v] = bases[f], k = 1 + f * 4;
    set(k, u, v);
    if (ext[f]) { set(k + 1, u + 0.4, v * 1.05); set(k + 2, u + 0.65, v * 1.1); set(k + 3, u + 0.85, v * 1.12); }
    else { set(k + 1, u + 0.3, v); set(k + 2, u + 0.05, v); set(k + 3, u - 0.1, v); }
  }
  return { pts, side: 'Right' };
}
function face(blend = {}, dx = 0) {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries({ 1: [0.5, 0.42], 10: [0.5, 0.25], 152: [0.5, 0.6] })) { pts[i * 3] = x + dx; pts[i * 3 + 1] = y; }
  return { pts, blend: { jawOpen: 0.05, ...blend } };
}
const fr = (hands, blend, dx) => extract({ face: face(blend, dx), hands, aspect: 1 });
const THUMB = [1, 0, 0, 0, 0], PEACE = [0, 1, 1, 0, 0], OPEN = [1, 1, 1, 1, 1], FIST = [0, 0, 0, 0, 0], POINT = [0, 1, 0, 0, 0];

// 1) 比讚：拇指朝上，手在胸前右邊
const act = [], base = [];
for (let k = 0; k < 3; k++) for (let i = 0; i < 28; i++) act.push(fr([hand(0.68 + k * 0.02 + rnd() * 0.02, 0.78 + rnd() * 0.02, 0.1 + k * 0.006, rnd() * 0.15, THUMB)], {}, rnd() * 0.02));
for (let i = 0; i < 70; i++) base.push(fr(i % 5 === 0 ? [hand(0.6 + rnd() * 0.1, 0.5, 0.1, rnd() * 0.5, OPEN)] : [], { jawOpen: 0.05 + Math.abs(rnd()) * 0.2 }, rnd() * 0.05));
const t1 = buildTemplate(act, base);
console.log('比讚模板：', t1.error || `用到 ${t1.tpl.uses}，品質 ${t1.quality.toFixed(2)}，警告 ${t1.warn.length}`);
const s = (hands, blend) => match(t1.tpl, fr(hands, blend)).score;
check('比讚（換位置、大一點）', s([hand(0.62, 0.74, 0.12, 0.1, THUMB)]), 'high');
check('比讚（歪 15 度）', s([hand(0.7, 0.8, 0.1, -0.26, THUMB)]), 'high');
check('比 YA', s([hand(0.68, 0.78, 0.1, 0, PEACE)]), 'low');
check('張開手', s([hand(0.68, 0.78, 0.1, 0, OPEN)]), 'low');
check('食指朝上', s([hand(0.68, 0.78, 0.1, 0, POINT)]), 'low');
check('沒有手', s([]), 'low');
check('比讚但放在頭上', s([hand(0.55, 0.15, 0.1, 0, THUMB)]), 'low');

// 2) 只有表情：張大嘴
const a2 = [], b2 = [];
for (let i = 0; i < 80; i++) a2.push(fr([], { jawOpen: 0.6 + rnd() * 0.1 }));
for (let i = 0; i < 70; i++) b2.push(fr([], { jawOpen: 0.05 + Math.abs(rnd()) * 0.15 }));
const t2 = buildTemplate(a2, b2);
console.log('張嘴模板：', t2.error || `用到 ${t2.tpl.uses}`);
check('張大嘴', match(t2.tpl, fr([], { jawOpen: 0.55 })).score, 'high');
check('講話（微張）', match(t2.tpl, fr([], { jawOpen: 0.18 })).score, 'low');

// 3) 兩隻手：雙手比 YA
const a3 = [], b3 = [];
for (let i = 0; i < 80; i++) a3.push(fr([hand(0.3 + rnd() * 0.02, 0.7, 0.1, 0, PEACE), hand(0.7 + rnd() * 0.02, 0.7, 0.1, 0, PEACE)]));
for (let i = 0; i < 70; i++) b3.push(fr([]));
const t3 = buildTemplate(a3, b3);
console.log('雙手 YA 模板：', t3.error || `用到 ${t3.tpl.uses}，${t3.tpl.handCount} 隻手`);
check('雙手 YA', match(t3.tpl, fr([hand(0.32, 0.72, 0.1, 0.1, PEACE), hand(0.68, 0.7, 0.1, -0.1, PEACE)])).score, 'high');
check('只有一隻手 YA', match(t3.tpl, fr([hand(0.32, 0.72, 0.1, 0, PEACE)])).score, 'low');
check('雙手張開', match(t3.tpl, fr([hand(0.3, 0.7, 0.1, 0, OPEN), hand(0.7, 0.7, 0.1, 0, OPEN)])).score, 'low');

// 4) 沒拍到東西
const t4 = buildTemplate(b3.slice(0, 40), b3);
check('跟平常一樣 → 錄製失敗', t4.error ? 0 : 1, 'low');

// 5) 引擎：設定裡的自訂動作會變成反應、比讚會觸發、刪掉就移除
const { Engine } = await import('../src/page/engine.js');
const { mergeSettings } = await import('../src/lib/settings.js');
const ctxStub = { sampleRate: 48000, createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
const eng = new Engine({ ensure: () => ctxStub, play() {}, setMonitorVolume() {}, decode: async () => null });
const set = mergeSettings({ custom: [{ id: 'custom-a', name: '比讚', tpl: t1.tpl, mode: 'fly' }], reactions: { 'custom-a': { threshold: 0.5 } } });
for (const id of Object.keys(set.reactions)) if (id !== 'custom-a') set.reactions[id].enabled = false;
await eng.applySettings(set);
const st = eng.states.find((x) => x.r.id === 'custom-a');
check('引擎有自訂反應', st ? 1 : 0, 'high');
check('需要手部模型', eng.needsHands() ? 1 : 0, 'high');
const raw = (hands) => ({ face: face(), hands, aspect: 1 });
for (let i = 0; i < 12; i++) eng.onDetection(raw([hand(0.68, 0.78, 0.1, 0, THUMB)]), i * 66);
check('比讚會觸發', st.fired, 'high');
check('觸發的是 customShow', eng.active[0]?.st.r.effect.type === 'customShow' ? 1 : 0, 'high');
await eng.applySettings(mergeSettings({ ...set, custom: [] }));
check('刪掉後移除', eng.states.some((x) => x.r.id === 'custom-a') ? 1 : 0, 'low');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
