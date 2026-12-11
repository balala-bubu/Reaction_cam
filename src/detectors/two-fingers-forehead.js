// 觸發器：食指＋中指併攏點在額頭上（七龍珠「瞬間移動」的手勢）
// 食指、中指伸直而且靠在一起，無名指、小指收起；兩個指尖的中點在額頭（眉毛以上、頭頂以下，左右不超出臉太多）。
// 「放上去」才算一次：成立後分數只維持 latch 毫秒，之後手一直放著也是 0，要放下來再放上去才會再觸發
// （不然消失之後手還沒放下，就馬上又「回來」了）。
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'twoFingersForehead',
  needs: 'hands',
  description: '食指＋中指併攏點額頭（瞬間移動手勢）；放上去才算一次',
  params: { latch: '放上去之後多久內算成立（毫秒），預設 1200；之後要放下再放上去' },
  create(params = {}) {
    const latch = params.latch ?? 1200;
    let since = null, spent = false;
    return {
      reset() { since = null; spent = false; },
      update(frame, now = performance.now()) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) { since = null; spent = false; return { score: 0, info: { text: '瞬移手勢 —（沒看到臉）' } }; }
        const F = (i) => pt(f.pts, i, a);
        const top = F(10), chin = F(152);
        const fh = dist(top, chin) || 1;
        const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh; // 往頭頂的方向
        const rx = -uy, ry = ux;
        let raw = 0;
        for (const h of frame.hands || []) {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0);
          const palm = dist(w, P(9)) || 1;
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
          const two = Math.min(ramp(reach(8, 6), 0.92, 1.05), ramp(reach(12, 10), 0.92, 1.05)); // 0.6.3 放寬：指頭朝鏡頭時看起來會變短
          const curled = Math.min(ramp(reach(16, 14), 1.3, 1.05), ramp(reach(20, 18), 1.3, 1.05)); // 0.6.3 放寬
          const together = ramp(dist(P(8), P(12)) / palm, 1.0, 0.6);
          // 兩個指尖的中點，以下巴為原點量：往上幾個臉長、左右幾個臉長
          const t = [(P(8)[0] + P(12)[0]) / 2, (P(8)[1] + P(12)[1]) / 2];
          const up = ((t[0] - chin[0]) * ux + (t[1] - chin[1]) * uy) / fh;
          const side = Math.abs((t[0] - top[0]) * rx + (t[1] - top[1]) * ry) / fh;
          const atForehead = Math.min(ramp(up, 0.5, 0.65), ramp(up, 1.5, 1.25), ramp(side, 0.95, 0.65)); // 眉毛附近、太陽穴也算
          raw = Math.max(raw, Math.min(two, curled, together, atForehead));
        }
        // 放上去才算：成立後 latch 毫秒內給分，之後歸零，直到手放下（分數掉到 0.3 以下）
        let score = raw;
        if (raw >= 0.3) {
          since ??= now;
          if (spent || now - since > latch) { spent = true; score = 0; }
        } else { since = null; spent = false; }
        const hint = spent ? '（手放下再放上去）' : (frame.hands || []).length ? '' : '（沒看到手）';
        return { score, info: { text: `瞬移手勢 ${raw.toFixed(2)}${hint}` } };
      },
    };
  },
};
