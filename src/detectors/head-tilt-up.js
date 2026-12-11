// 觸發器：頭往後仰（臉朝上）
// 鼻尖到兩眼連線的垂直距離（相對兩眼距離）：頭往後仰時，鼻尖在畫面上會往眼睛靠近 → 變小。
// 「往上」用兩眼連線的垂直方向，不用下巴，這樣張大嘴笑也不會影響。會先校準你平常的值。
import { dist, pt } from '../lib/math.js';

export default {
  name: 'headTiltUp',
  needs: 'face',
  description: '頭往後仰、臉朝上',
  params: { full: '鼻眼距離少多少（相對兩眼距離）算滿分，預設 0.15' },
  create({ full = 0.15 } = {}) {
    let base = null, warm = [];
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '仰頭 —' } };
        const P = (i) => pt(f.pts, i, a);
        const eo = P(33), ei = P(263), n = P(1);
        const iod = dist(eo, ei) || 1;
        // 兩眼連線的方向，轉 90 度當作「往下」
        const vx = (ei[0] - eo[0]) / iod, vy = (ei[1] - eo[1]) / iod;
        const dx = -vy, dy = vx; // 往下（畫面 y 往下為正時，右轉 90 度）
        const down = ((n[0] - (eo[0] + ei[0]) / 2) * dx + (n[1] - (eo[1] + ei[1]) / 2) * dy) / iod;
        const r = Math.abs(down);
        if (!base) {
          warm.push(r);
          if (warm.length >= 15) { base = warm.reduce((s, v) => s + v, 0) / warm.length; warm = []; }
          return { score: 0, info: { text: '仰頭 校準中', calibrating: true } };
        }
        const v = (base - r) / full;
        if (v < 0.2) base += (r - base) * 0.02;
        return { score: Math.max(0, v), info: { text: `仰頭 ${Math.max(0, v).toFixed(2)}` } };
      },
      reset() { base = null; warm = []; },
    };
  },
};
