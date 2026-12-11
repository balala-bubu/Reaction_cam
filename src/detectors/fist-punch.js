// 觸發器：握拳朝鏡頭出拳（拳頭靠近鏡頭 → 在畫面上變大）
// 握拳：四根手指的指尖都不比第二關節遠（彎起來）。
// 靠近鏡頭：手掌大小（手腕到中指根部）÷ 臉長，平常放在胸前約 0.4~0.5，往鏡頭推會變大。
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'fistPunch',
  needs: 'hands',
  description: '握拳朝鏡頭推出去（拳頭變大）',
  params: { near: '手掌大小 ÷ 臉長到多少算滿分，預設 0.75' },
  create({ near = 0.75 } = {}) {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '出拳 —（沒看到臉）' } };
        const fh = dist(pt(f.pts, 10, a), pt(f.pts, 152, a)) || 1;
        let best = 0, bestSize = 0;
        for (const h of frame.hands || []) {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0);
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
          const fist = Math.min(...[[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => ramp(reach(t, p), 1.1, 0.95)));
          // 拳頭正對鏡頭時手指會擠在一起，用整隻手的外框大小比較穩
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let i = 0; i < 21; i++) { const q = P(i); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
          const size = Math.max(x1 - x0, y1 - y0) / fh;
          const close = ramp(size, near * 0.7, near);
          bestSize = Math.max(bestSize, size);
          best = Math.max(best, Math.min(fist, close));
        }
        return { score: best, info: { text: `出拳 ${best.toFixed(2)}${(frame.hands || []).length ? `（拳頭大小 ${bestSize.toFixed(2)}）` : '（沒看到手）'}` } };
      },
    };
  },
};
