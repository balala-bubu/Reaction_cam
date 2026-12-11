// 觸發器：雙手舉高、張開，放在頭的兩側（「Absolute Cinema」）
// 跟「抱頭」的差別：手離頭比較遠（左右 1.3 個臉長以外），而且手掌張開。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];
const TIPS = [[8, 6], [12, 10], [16, 14], [20, 18]];

export default {
  name: 'handsUp',
  needs: 'hands',
  description: '雙手張開舉在頭兩側（離頭有段距離）',
  params: { minHands: '至少幾隻手，預設 2' },
  create({ minHands = 2 } = {}) {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '舉手 —（沒看到臉）' } };
        const P = (i) => pt(f.pts, i, a);
        const top = P(10), chin = P(152), eo = P(33), ei = P(263);
        const fh = dist(top, chin) || 1;
        const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh;
        const rx = -uy, ry = ux;
        const cx = (eo[0] + ei[0]) / 2, cy = (eo[1] + ei[1]) / 2;
        const per = (frame.hands || []).map((h) => {
          const H = (i) => pt(h.pts, i, a);
          let x = 0, y = 0;
          for (const i of PALM) { const q = H(i); x += q[0]; y += q[1]; }
          x /= PALM.length; y /= PALM.length;
          const up = ((x - cx) * ux + (y - cy) * uy) / fh;
          const side = Math.abs((x - cx) * rx + (y - cy) * ry) / fh;
          const w = H(0);
          const ext = TIPS.filter(([t, p]) => dist(H(t), w) > dist(H(p), w) * 1.1).length;
          return Math.min(ramp(up, -0.6, -0.2), ramp(up, 2.2, 1.6), ramp(side, 0.9, 1.3), ramp(side, 3.5, 3.0), ramp(ext, 1, 3));
        }).sort((p, q) => q - p);
        const h1 = per[0] || 0, h2 = per[1] || 0;
        const score = minHands >= 2 ? 0.8 * h2 + 0.2 * h1 : h1;
        return { score, info: { text: `舉手 ${per.filter((v) => v > 0.5).length}/${minHands}` } };
      },
    };
  },
};
