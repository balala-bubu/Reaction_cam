// 觸發器：用食指指著自己（臉或胸口）——「我？」
// 食指尖在臉附近（離鼻尖 0.8 個臉長以內），或在下巴下方的胸口位置（往下 0.6~3 個臉長、左右 1.2 個臉長以內），
// 食指伸出、其他三指收起，而且食指不是直直朝上（那是「我有個想法」）。
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'pointAtSelf',
  needs: 'hands',
  description: '食指指著自己（臉或胸口）',
  params: {},
  create() {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '指自己 —（沒看到臉）' } };
        const F = (i) => pt(f.pts, i, a);
        const top = F(10), chin = F(152);
        const fh = dist(top, chin) || 1;
        const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh;
        const rx = -uy, ry = ux;
        let best = 0;
        for (const h of frame.hands || []) {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0);
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
          const idx = ramp(reach(8, 6), 1.0, 1.15);
          const curled = Math.min(ramp(reach(12, 10), 1.15, 0.95), ramp(reach(16, 14), 1.15, 0.95), ramp(reach(20, 18), 1.15, 0.95));
          // 食指尖的位置（以下巴為原點）
          const t = P(8);
          const down = -((t[0] - chin[0]) * ux + (t[1] - chin[1]) * uy) / fh;
          const side = Math.abs((t[0] - chin[0]) * rx + (t[1] - chin[1]) * ry) / fh;
          const atChest = Math.min(ramp(down, 0.3, 0.6), ramp(down, 3.5, 3.0), ramp(side, 1.6, 1.2));
          const atFace = ramp(dist(t, F(1)) / fh, 0.9, 0.6);
          const atSelf = Math.max(atChest, atFace);
          // 食指方向：直直朝上就不算
          const m = P(5);
          const upness = -(t[1] - m[1]) / (dist(t, m) || 1);
          const notUp = ramp(upness, 0.95, 0.8);
          best = Math.max(best, Math.min(idx, curled, atSelf, notUp));
        }
        return { score: best, info: { text: `指自己 ${best.toFixed(2)}${(frame.hands || []).length ? '' : '（沒看到手）'}` } };
      },
    };
  },
};
