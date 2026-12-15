// 誤判回饋的計算（0.19.0）：純函式，不碰 DOM／chrome。
// 存檔 rcLearning = { version: 1, items: { [反應id]: { base, applied, samples: [{ k, at, peak, frames }] } } }
//   k＝'pos'（正確／沒觸發補錄）或 'neg'（誤觸）；peak＝能維持住的最高分；frames＝特徵（之後的 KNN 用）
//   base＝學習前的門檻（撤銷、清除會回到這裡）；applied＝學習後寫進設定的門檻
import { sustained } from './gesture-history.js';

export const LEARNING_KEY = 'rcLearning';
const MAX_SAMPLES = 30, MAX_EVENT_SAMPLES = 10;
const ID_OK = /^[a-z][a-z0-9-]{0,63}$/i;
export const validId = (id) => typeof id === 'string' && ID_OK.test(id) && id !== 'constructor';
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

// 讀進來的資料（存檔、頁面訊息）先過濾，壞的就丟掉
export function cleanItem(it) {
  if (!it || !Array.isArray(it.samples) || !Number.isFinite(it.base) || !Number.isFinite(it.applied)) return null;
  const samples = it.samples.filter((s) => (s?.k === 'pos' || s?.k === 'neg') && Number.isFinite(s.peak) && Array.isArray(s.frames)).slice(-2 * MAX_SAMPLES);
  return samples.length ? { base: it.base, applied: it.applied, samples } : null;
}
export function cleanItems(data) {
  const out = {};
  for (const [id, it] of Object.entries(data?.items || {})) { const c = validId(id) && cleanItem(it); if (c) out[id] = c; }
  return out;
}

// 門檻要怎麼調。每次都從 base 重算，所以撤銷＝拿掉最後一筆再算一次。
// state：base 不用動｜learned 調過了｜overlap 誤觸跟正確的分數混在一起（維持現在的門檻）｜limit 誤觸分數太高，只靠誤觸樣本擋不住
export function learnThreshold({ base, samples, current = base, min = 0.1, max = 1.5 }) {
  const of = (k) => samples.filter((s) => s.k === k).map((s) => s.peak).sort((a, b) => a - b);
  const P = of('pos'), N = of('neg');
  const clamp = (v) => r2(Math.max(min, Math.min(max, v)));
  const out = (v, state) => ({ threshold: v, state });
  if (!P.length && !N.length) return out(base, 'base');
  if (!P.length) {
    const hi = N.at(-1);
    if (hi < base) return out(base, 'base');
    // 沒有正確樣本可以對照：一次最多加 0.15，而且不超過 0.9（很多觸發器滿分就是 1，超過就永遠不會觸發）
    const cap = Math.max(base, Math.min(0.9, base + 0.15 * N.length));
    const thr = clamp(Math.min(hi * 1.03 + 0.02, cap));
    return out(thr, thr > hi ? 'learned' : 'limit');
  }
  const lo = P[Math.floor((P.length - 1) * 0.2)]; // 正確樣本多了以後，容許最低的兩成沒過
  if (!N.length) {
    if (lo > base) return out(base, 'base');
    return out(clamp(Math.max(lo * 0.92, base - 0.15 * P.length)), 'learned');
  }
  const hi = N.at(-1);
  if (lo < hi + 0.05) return out(current, 'overlap');
  if (base > hi && base < lo) return out(base, 'base');
  return out(clamp(hi + (lo - hi) * 0.55), 'learned');
}

const slimFeat = (f) => ({
  hands: f.hands.map((h) => ({ shape: h.shape.map(r3), pos: h.pos && h.pos.map(r3), ang: r3(h.ang) })),
  face: f.face && f.face.map(r3), pose: f.pose && f.pose.map(r3),
});

// 一段畫面 → 樣本。靜態姿勢存分數最高那段的 3 格；甩動類（tunable false）存整段最多 40 格。
export function makeSample(kind, frames, id, { holdMs = 0, tunable = true, at = Date.now() } = {}) {
  let { peak, at: end } = sustained(frames, id, holdMs);
  if (end < 0) ({ peak, at: end } = sustained(frames, id)); // 片段不夠長就看單格最高分
  let pick;
  if (tunable) {
    const e = end < 0 ? frames.length - 1 : end;
    pick = frames.slice(0, e + 1).filter((f) => frames[e].t - f.t <= Math.max(holdMs, 100)).slice(-3);
  } else {
    const step = Math.max(1, frames.length / 40);
    pick = Array.from({ length: Math.min(40, frames.length) }, (_, i) => frames[Math.floor(i * step)]);
  }
  const t0 = pick[0]?.t ?? 0;
  return { k: kind, at, peak: r3(peak), frames: pick.map((f) => ({ t: Math.round(f.t - t0), ...slimFeat(f.feat) })) };
}

// 加一筆：使用者中途自己拉過滑桿的話，以他拉的為新的起點
export function addSample(item, sample, current, { tunable = true } = {}) {
  const moved = !item || Math.abs(item.applied - current) > 0.001;
  const limit = tunable ? MAX_SAMPLES : MAX_EVENT_SAMPLES;
  let samples = [...(item?.samples || []), sample];
  const same = samples.filter((s) => s.k === sample.k);
  if (same.length > limit) samples = samples.filter((s) => s !== same[0]);
  return { base: moved ? current : item.base, applied: current, samples };
}
