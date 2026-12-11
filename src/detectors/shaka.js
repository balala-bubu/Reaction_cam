// 觸發器：🤙 手勢（拇指和小指伸出，食指、中指、無名指收起來）
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'shaka',
  needs: 'hands',
  description: '🤙 拇指＋小指伸出，其他三指收起',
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
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
          const pinky = ramp(reach(20, 18), 1.05, 1.25);
          const curled = Math.min(ramp(reach(8, 6), 1.15, 0.95), ramp(reach(12, 10), 1.15, 0.95), ramp(reach(16, 14), 1.15, 0.95));
          // 拇指：指尖離食指根部夠遠（張開），而且比拇指第一關節更遠離手腕
          const thumbOut = Math.min(ramp(dist(P(4), P(5)) / size, 0.45, 0.7), ramp(reach(4, 3), 1.0, 1.1));
          best = Math.max(best, Math.min(pinky, curled, thumbOut));
        }
        return { score: best, info: { text: `🤙 ${best.toFixed(2)}${(frame.hands || []).length ? '' : '（沒看到手）'}` } };
      },
    };
  },
};
