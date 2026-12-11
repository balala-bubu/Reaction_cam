// 觸發器：結十字印（影分身）——兩隻手各伸出食指（中指伸不伸都可以），兩隻手的手指交叉成「十」
//   每隻手：食指伸直（指尖離手腕比第二關節遠）、無名指＋小指彎；中指也伸直就用兩指中間當那根手指
//   十字：兩隻手的手指方向（指根中點 → 指尖中點）夾角 55°～125°（越接近 90° 越好）
//   交叉：兩段手指（指根 → 指尖）最近的距離 ≤ 0.35 手掌長（真的疊在一起，不是兩隻手各比各的）
// 「結一次才算一次」（跟瞬移手勢一樣）：成立後分數只維持 latch 毫秒，要把手放開（分數 < 0.3）再結一次才會再觸發，
// 不然分身出來之後手還沒放開，就馬上又收回去了。
import { ramp, dist, pt } from '../lib/math.js';

// 點到線段距離、兩線段最近距離
function segDist(p, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2));
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
}
function crosses(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
const segSeg = (a, b, c, d) => (crosses(a, b, c, d) ? 0 : Math.min(segDist(a, c, d), segDist(b, c, d), segDist(c, a, b), segDist(d, a, b)));

// 一隻手的「結印手指」：食指一定要伸直；中指伸直也可以（兩指印），彎著也可以（單根食指印，0.11.2 使用者照片）。
// 無名指＋小指要彎。回傳那根（或兩根）手指的線段：指根 → 指尖。
export function signFinger(h, a = 1) {
  const P = (i) => pt(h.pts, i, a);
  const w = P(0);
  const palm = dist(w, P(9)) || 1;
  const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
  const idx = ramp(reach(8, 6), 0.92, 1.05);
  const mid = ramp(reach(12, 10), 0.92, 1.05);
  const curled = Math.min(ramp(reach(16, 14), 1.5, 1.12), ramp(reach(20, 18), 1.5, 1.12));
  const both = mid > 0.5;
  const base = both ? [(P(5)[0] + P(9)[0]) / 2, (P(5)[1] + P(9)[1]) / 2] : P(5);
  const tip = both ? [(P(8)[0] + P(12)[0]) / 2, (P(8)[1] + P(12)[1]) / 2] : P(8);
  return { s: Math.min(idx, curled), base, tip, palm, both };
}

export default {
  name: 'crossSign',
  needs: 'hands',
  description: '結十字印（兩手食指交叉成十字，中指一起伸也可以）；結一次算一次，要放開再結才會再觸發',
  params: { latch: '結好之後多久內算成立（毫秒），預設 1200；之後要放開再結一次' },
  create(params = {}) {
    const latch = params.latch ?? 1200;
    let since = null, spent = false, fingerAt = -1e9;
    return {
      reset() { since = null; spent = false; },
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1, hs = frame.hands || [];
        let raw = 0, txt = hs.length < 2 ? `（看到 ${hs.length} 隻手）` : '';
        if (hs.length >= 2) {
          const A = signFinger(hs[0], a), B = signFinger(hs[1], a);
          const va = [A.tip[0] - A.base[0], A.tip[1] - A.base[1]], vb = [B.tip[0] - B.base[0], B.tip[1] - B.base[1]];
          const cos = Math.abs(va[0] * vb[0] + va[1] * vb[1]) / ((Math.hypot(...va) * Math.hypot(...vb)) || 1);
          const pal = (A.palm + B.palm) / 2;
          const near = segSeg(A.base, A.tip, B.base, B.tip) / pal;
          raw = Math.min(A.s, B.s, ramp(cos, 0.57, 0.35), ramp(near, 0.6, 0.35));
          txt = `（手指 ${A.s.toFixed(1)}/${B.s.toFixed(1)} 夾角${Math.round((Math.acos(Math.min(1, cos)) * 180) / Math.PI)}° 距${near.toFixed(1)}）`;
        }
        // 0.11.2 備援：兩隻手疊在一起時手部模型常常只抓到一隻（使用者實測偵測不到、照片只抓到 0～1 隻）
        //   → 抓到的那隻有結印手指（或 0.8 秒內剛看過），再看身體模型：兩手腕靠近、在臉／胸前、
        //     兩隻手的方向（手腕 → 身體模型的食指點 19／20）差不多垂直 → 也算十字印（分數打 0.95 折）
        for (const h of hs) if (signFinger(h, a).s >= 0.6) fingerAt = now;
        const P = frame.pose?.pts;
        if (hs.length < 2 && P && now - fingerAt < 800) {
          const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
          const vis = (i) => P[i * 4 + 3];
          const ls = q(11), rs = q(12), nose = q(0), w1 = q(15), w2 = q(16), i1 = q(19), i2 = q(20);
          const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
          const d = Math.hypot(w1[0] - w2[0], w1[1] - w2[1]) / S;
          const low = ((w1[1] + w2[1]) / 2 - nose[1]) / S;
          const v1 = [i1[0] - w1[0], i1[1] - w1[1]], v2 = [i2[0] - w2[0], i2[1] - w2[1]];
          const c = Math.abs(v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1);
          const one = hs.length === 1 ? signFinger(hs[0], a).s : 0.9;
          const fb = 0.95 * Math.min(one, ramp(d, 1.0, 0.7), ramp(low, -1.8, -1.4), ramp(low, 1.6, 1.2), ramp(c, 0.8, 0.5), ramp(Math.min(vis(15), vis(16)), 0.3, 0.55));
          if (fb > raw) { raw = fb; txt = `（備援：${hs.length} 隻手＋身體 腕距${d.toFixed(1)} 方向夾角${Math.round((Math.acos(Math.min(1, c)) * 180) / Math.PI)}°）`; }
        }
        let score = raw;
        if (raw >= 0.3) {
          since ??= now;
          if (spent || now - since > latch) { spent = true; score = 0; }
        } else { since = null; spent = false; }
        return { score, info: { text: `🥷 十字印 ${raw.toFixed(2)}${spent ? '（放開再結一次）' : txt}` } };
      },
    };
  },
};
