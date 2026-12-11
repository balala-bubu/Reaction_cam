// 觸發器：手掌靠在耳朵旁邊（「我聽不到～」「再說一次？」）
// 耳朵位置用臉部輪廓最外側的點（234 = 畫面左邊那側、454 = 右邊那側）代替。
// 條件：手掌中心離其中一邊耳朵不到 0.6 個臉長、手是張開的（至少三根手指伸直）。
// 兩隻手都在耳朵附近 = 抱頭，不是在聽 → 大幅降分。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];
const TIPS = [[8, 6], [12, 10], [16, 14], [20, 18]];

export default {
  name: 'handToEar',
  needs: 'hands',
  description: '一隻手張開放在耳朵旁邊（在聽）',
  params: { near: '離耳朵多近（幾個臉長）算滿分，預設 0.35；0.7 以外為 0' },
  create({ near = 0.35 } = {}) {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '聽 —（沒看到臉）' } };
        const P = (i) => pt(f.pts, i, a);
        const fh = dist(P(10), P(152)) || 1;
        const ears = [P(234), P(454)];
        let best = 0, bestD = Infinity, nearCount = 0;
        for (const h of frame.hands || []) {
          const H = (i) => pt(h.pts, i, a);
          let x = 0, y = 0;
          for (const i of PALM) { const q = H(i); x += q[0]; y += q[1]; }
          const palm = [x / PALM.length, y / PALM.length];
          const d = Math.min(...ears.map((e) => dist(palm, e))) / fh;
          const w = H(0);
          const ext = TIPS.filter(([t, p]) => dist(H(t), w) > dist(H(p), w) * 1.1).length;
          const s = Math.min(ramp(d, 0.7, near), ramp(ext, 1, 3));
          if (s > best) best = s;
          bestD = Math.min(bestD, d);
          if (d < 0.7) nearCount++;
        }
        if (nearCount >= 2) best *= 0.2;
        return { score: best, info: { text: `手到耳朵 ${best.toFixed(2)}${bestD < Infinity ? `（距離 ${bestD.toFixed(2)}）` : '（沒看到手）'}` } };
      },
    };
  },
};
