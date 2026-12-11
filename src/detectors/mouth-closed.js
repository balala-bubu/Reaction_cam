// 觸發器：嘴巴閉著（用 MediaPipe 表情係數 jawOpen；跟 mouthOpen 相反）
// jawOpen ≤ closed → 滿分；≥ open → 0。用來跟「抱頭張嘴」分開：張嘴時這個分數掉到 0。
import { ramp } from '../lib/math.js';

export default {
  name: 'mouthClosed',
  needs: 'face',
  description: '嘴巴閉著（不能張嘴）',
  params: { closed: 'jawOpen 低於多少算滿分，預設 0.08', open: 'jawOpen 到多少就算張嘴（0 分），預設 0.22' },
  create({ closed = 0.08, open = 0.22 } = {}) {
    return {
      update(frame) {
        const b = frame.face?.blend;
        if (!b) return { score: 0, info: { text: '閉嘴 —' } };
        const j = b.jawOpen || 0;
        const v = ramp(j, open, closed);
        return { score: v, info: { text: `閉嘴 ${v.toFixed(2)}（jawOpen ${j.toFixed(2)}）` } };
      },
    };
  },
};
