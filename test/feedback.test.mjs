import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GestureHistory, missedFrames, sustained } from '../src/lib/gesture-history.js';
import { addSample, cleanItems, learnThreshold, makeSample, validId } from '../src/lib/learning.js';

const feat = { hands: [{ shape: Array(42).fill(0.12345), pos: [0.1, 0.2], ang: 0 }], face: Array(18).fill(0), pose: null };
const fill = (h, from, scores, step = 50) => scores.forEach((s, i) => h.push(from + i * step, feat, { a: s }));
const neg = (peak) => ({ k: 'neg', at: 0, peak, frames: [] }), pos = (peak) => ({ ...neg(peak), k: 'pos' });

test('維持分數：單格尖峰不算，中斷超過 250ms 不算連續', () => {
  const f = (xs, step = 50) => xs.map((s, i) => ({ t: i * step, scores: { a: s } }));
  assert.equal(sustained(f([0, 1, 0, 0.5, 0.6, 0.5]), 'a', 100).peak, 0.5);
  assert.equal(sustained(f([0, 1, 0]), 'a').peak, 1);
  assert.equal(sustained(f([1, 1, 1], 300), 'a', 300).peak, 0);
});
test('只留 8 秒；觸發片段在之後仍保留', () => {
  const h = new GestureHistory();
  fill(h, 0, Array(40).fill(0.8)); h.trigger('a', 1000, 100);
  fill(h, 2000, Array(400).fill(0));
  assert.ok(h.frames[0].t >= h.frames.at(-1).t - 8000);
  const clip = h.clipOf(h.last('a', 21950));
  assert.equal(clip[0].t, 0); assert.equal(clip.at(-1).t, 1700);
  assert.equal(h.last('a', 1000 + 180000), null);
});
test('凍結後繼續動不影響；已觸發的那段不當成漏判', () => {
  const h = new GestureHistory();
  fill(h, 0, Array(40).fill(0.9)); h.trigger('a', 1000);
  fill(h, 4000, Array(10).fill(0.4));
  const clip = h.freeze(4500);
  fill(h, 5000, Array(10).fill(1));
  assert.equal(sustained(missedFrames(clip, 'a').filter((f) => f.t > 1700 && f.t < 4000), 'a').peak, 0.9);
  assert.ok(missedFrames(clip, 'a').every((f) => f.t > 1700));
});
test('門檻：只有誤觸時每次最多加 0.15、不超過 0.9', () => {
  assert.deepEqual(learnThreshold({ base: 0.6, samples: [neg(0.65)] }), { threshold: 0.69, state: 'learned' });
  assert.deepEqual(learnThreshold({ base: 0.6, samples: [neg(1)] }), { threshold: 0.75, state: 'limit' });
  assert.equal(learnThreshold({ base: 0.6, samples: Array(9).fill(neg(1)) }).threshold, 0.9);
});
test('門檻：有正確樣本就落在兩者之間；重疊時不動；已經分得開也不動', () => {
  assert.equal(learnThreshold({ base: 0.6, samples: [neg(0.8), pos(1.2)] }).threshold, 1.02);
  assert.deepEqual(learnThreshold({ base: 0.6, samples: [neg(0.8), pos(0.78)] }), { threshold: 0.6, state: 'overlap' });
  assert.equal(learnThreshold({ base: 0.6, current: 0.74, samples: [neg(0.8), pos(0.78)] }).threshold, 0.74);
  assert.deepEqual(learnThreshold({ base: 0.6, samples: [neg(0.4), pos(0.9)] }), { threshold: 0.6, state: 'base' });
  assert.equal(learnThreshold({ base: 0.6, samples: [pos(0.52)] }).threshold, 0.48);
  assert.equal(learnThreshold({ base: 0.6, samples: [pos(0.2)] }).threshold, 0.45);
  assert.equal(learnThreshold({ base: 0.6, samples: [] }).threshold, 0.6);
});
test('樣本：靜態最多 3 格；手拉過滑桿會換起點；數量有上限', () => {
  const frames = Array.from({ length: 30 }, (_, i) => ({ t: i * 50, feat, scores: { a: i === 10 ? 0.9 : 0.2 } }));
  const s = makeSample('neg', frames, 'a');
  assert.equal(s.peak, 0.9); assert.ok(s.frames.length <= 3); assert.equal(s.frames[0].hands[0].shape[0], 0.123);
  assert.equal(makeSample('pos', frames, 'a', { tunable: false }).frames.length, 30);
  let it = addSample(null, s, 0.6); it.applied = 0.75;
  assert.equal(addSample(it, s, 0.75).base, 0.6);
  assert.equal(addSample(it, s, 0.5).base, 0.5);
  for (let i = 0; i < 50; i++) it = addSample(it, { ...s }, it.applied);
  assert.equal(it.samples.length, 30);
});
test('存檔資料：壞的丟掉', () => {
  assert.ok(validId('rock-eyebrow') && !validId('__proto__') && !validId('constructor') && !validId('a b'));
  const items = cleanItems(JSON.parse('{"items":{"ok":{"base":0.6,"applied":0.7,"samples":[{"k":"neg","peak":1,"frames":[]},{"k":"x"}]},"bad":{"samples":1},"__proto__":{"base":1}}}'));
  assert.deepEqual(Object.keys(items), ['ok']); assert.equal(items.ok.samples.length, 1);
});

// 引擎＋回饋整條路：用假的觸發分數走一次誤觸 → 調門檻 → 撤銷
test('引擎：動作觸發才有紀錄，誤觸會調高門檻，撤銷會還原', async () => {
  const posts = [];
  globalThis.__EXT_ID__ = 'x'; globalThis.__VERSION__ = '0'; globalThis.__WEB__ = false;
  globalThis.window = { addEventListener() {}, postMessage: (m) => posts.push(m) };
  globalThis.location = { origin: 'x' };
  const { Engine } = await import('../src/page/engine.js');
  const { Feedback } = await import('../src/page/feedback.js');
  const { defaultSettings } = await import('../src/lib/settings.js');
  const mixer = { clicks: null, play() {}, ensure: () => ({ sampleRate: 48000, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n), duration: 1 }) }), setMonitorVolume() {} };
  const e = new Engine(mixer);
  const s = defaultSettings();
  for (const id of Object.keys(s.reactions)) s.reactions[id].enabled = id === 'shaka-cat';
  await e.applySettings(s);
  const st = e.states.find((x) => x.r.id === 'shaka-cat');
  let score = 0; st.det.update = () => ({ score, info: {} });
  assert.equal(e.states.find((x) => x.r.id === 'finger-gun').tunable, false);
  assert.equal(e.states.find((x) => x.r.id === 'mjolnir').tunable, false);
  assert.equal(st.tunable, true);
  performance.now = () => 103000;
  const base = 100000;
  const run = (from, n, v) => { score = v; for (let i = 0; i < n; i++) e.onDetection({ hands: [], aspect: 1 }, base + from + i * 50); };
  const fb = new Feedback({ engine: e });
  e.fire('shaka-cat', base - 9000); st.cooldownUntil = e.lockUntil = 0; e.active = [];
  assert.equal(fb.last(), null, '測試按鈕不算');
  run(0, 10, 0); run(500, 20, 0.66);
  const g = fb.last();
  assert.equal(g.id, 'shaka-cat');
  fb.label(g, false);
  assert.equal(fb.threshold('shaka-cat'), 0.7);
  assert.ok(posts.some((p) => p.patch?.reactions?.['shaka-cat']?.threshold === 0.7));
  fb.label(g, false); assert.equal(fb.items['shaka-cat'].samples.length, 1, '同一次不能重複標');
  fb.undo('shaka-cat');
  assert.equal(fb.threshold('shaka-cat'), 0.6); assert.equal(fb.items['shaka-cat'], undefined);
  // 漏判：效果播放中分數有到 → 說明原因，不調門檻
  run(2300, 8, 0.9); fb.missed('shaka-cat');
  assert.match(fb.note('shaka-cat'), /別的效果/); assert.equal(fb.items['shaka-cat'], undefined);
  e.history.reset(); run(2750, 5, 0.5); fb.missed('shaka-cat');
  assert.equal(fb.threshold('shaka-cat'), 0.46);
});
