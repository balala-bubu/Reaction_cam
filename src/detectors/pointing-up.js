// 觸發器：食指朝上（其他手指收起來）——「我有個想法」
// 用手自己的大小當尺（手腕到中指根部的距離），所以遠近都一樣。
//   食指：指尖離手腕明顯比第二關節遠（伸直），而且方向朝上
//   中指、無名指、小指：指尖不比第二關節遠（彎起來）
import { ramp, dist, pt } from '../lib/math.js';

const FINGERS = { index: [8, 6, 5], middle: [12, 10, 9], ring: [16, 14, 13], pinky: [20, 18, 17] };

export default {
  name: 'pointingUp',
  needs: 'hands',
  description: '食指朝上、其他手指收起',
  params: {},
  create() {
    return {
      update(frame) {
        const a = frame.aspect || 1;
        let best = 0;
        for (const h of frame.hands || []) {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0);
          const size = dist(w, P(9)) || 1;
          // 伸直程度：指尖到手腕 ÷ 第二關節到手腕（伸直約 1.4 以上，彎起來 1.0 以下）
          const reach = ([tip, pip]) => dist(P(tip), w) / (dist(P(pip), w) || 1);
          const idx = ramp(reach(FINGERS.index), 1.1, 1.3);
          const curled = Math.min(ramp(reach(FINGERS.middle), 1.15, 0.95), ramp(reach(FINGERS.ring), 1.15, 0.95), ramp(reach(FINGERS.pinky), 1.15, 0.95));
          // 朝上：食指根部 → 指尖的方向，往上為正（畫面 y 往下，所以取負）
          const t = P(8), m = P(5);
          const up = -(t[1] - m[1]) / (dist(t, m) || 1);
          const upward = ramp(up, 0.5, 0.8);
          const long = ramp(dist(t, m) / size, 0.4, 0.6); // 食指要夠長（不是握拳的誤判）
          best = Math.max(best, Math.min(idx, curled, upward, long));
        }
        return { score: best, info: { text: `食指朝上 ${best.toFixed(2)}${(frame.hands || []).length ? '' : '（沒看到手）'}` } };
      },
    };
  },
};
