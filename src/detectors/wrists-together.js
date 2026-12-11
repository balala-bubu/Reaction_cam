// 觸發器：兩隻手腕靠在一起、放在胸前（不在臉上、不舉高）—— 用身體姿勢模型
// 給「雙手交疊」用：兩手疊在一起時手部模型常常只抓到一隻手，甚至一隻都抓不到，
// 身體模型還是看得到兩個手腕的位置。
// 身體關鍵點：0 鼻子、11/12 肩膀、15/16 手腕（每點 x, y, z, visibility）。尺＝兩肩距離 S。
//   手腕靠近：兩手腕距離 ≤ near S 滿分，near + 0.3 S 以外 0
//   在胸前：手腕中點比鼻子低 0.35 S 以上（抱頭、雙手舉高、手放臉上都不算）
//   兩個手腕都要看得到（visibility ≥ 0.5 滿分；手在畫面外時模型會亂猜，不能用）
import { ramp } from '../lib/math.js';

export default {
  name: 'wristsTogether',
  needs: 'pose',
  description: '兩隻手腕靠在一起、放在胸前（不在臉上、不舉高），用身體姿勢模型',
  params: { near: '兩手腕多近（幾個肩寬）算滿分，預設 0.45', far: '多遠以外為 0（幾個肩寬），預設 near + 0.3' },
  create({ near = 0.45, far } = {}) {
    return {
      update(frame) {
        const P = frame.pose?.pts, a = frame.aspect || 1;
        if (!P) return { score: 0, info: { text: '手腕靠攏（身體）—（沒看到身體）' } };
        const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
        const ls = q(11), rs = q(12), nose = q(0), w1 = q(15), w2 = q(16);
        const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
        const d = Math.hypot(w1[0] - w2[0], w1[1] - w2[1]) / S;
        const low = ((w1[1] + w2[1]) / 2 - nose[1]) / S;
        const vis = Math.min(P[15 * 4 + 3], P[16 * 4 + 3]);
        const score = Math.min(ramp(d, far ?? near + 0.3, near), ramp(low, 0.1, 0.35), ramp(vis, 0.2, 0.5));
        return { score, info: { text: `手腕靠攏（身體）${score.toFixed(2)}（距${d.toFixed(2)}低${low.toFixed(1)}見${vis.toFixed(1)}）` } };
      },
    };
  },
};
