// 觸發器：雙手抱在頭後面（放鬆、手肘張開）—— 用身體姿勢模型看手肘，不靠手部模型
// （手整個藏在頭後面時手部模型一隻手都看不到，0.9.10 實測）。
// 身體關鍵點：0 鼻子、7/8 耳朵、11/12 肩膀、13/14 手肘、15/16 手腕。尺＝兩肩距離 S。
// 每一邊都要：
//   手肘抬高：手肘不低於肩膀 0.15 S 以上（手垂著／比槍時手肘在肩膀下 0.5 S 以上 → 0）
//   手肘張開：手肘離頭中心（兩耳中點）左右 ≥ 0.65 S
//   手腕在頭附近：手腕離頭中心 ≤ 0.7 S（1.0 S 以外 → 0；雙手舉高時手腕遠在頭上）
//   手腕比手肘高（前臂往上折）
// 條件刻意不太嚴：臉很近的特寫（手肘在畫面外）模型會把手肘猜得偏低（0.9.11 使用者照片：肘高 0～-0.2）。
// 比槍、比手勢另外由觸發器 handsNotInFront 排除（手在臉前面或下巴以下就不算）。
// 兩邊取最低分（一定要兩手都抱頭）。手肘在畫面外時模型會推測位置，照樣用。
import { ramp } from '../lib/math.js';

export default {
  name: 'handsBehindHead',
  needs: 'pose',
  description: '雙手抱在頭後面（手肘張開抬高、手腕在頭旁邊），用身體姿勢模型',
  params: { near: '手腕離頭中心多近（幾個肩寬）算滿分，預設 0.7；1.0 以外為 0' },
  create({ near = 0.7 } = {}) {
    return {
      update(frame) {
        const P = frame.pose?.pts, a = frame.aspect || 1;
        if (!P) return { score: 0, info: { text: '抱頭（身體）—（沒看到身體）' } };
        const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
        const ls = q(11), rs = q(12);
        const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
        const e1 = q(7), e2 = q(8);
        const hx = (e1[0] + e2[0]) / 2, hy = (e1[1] + e2[1]) / 2; // 頭中心（兩耳中點）
        const shY = (ls[1] + rs[1]) / 2;
        const side = (el, wr) => {
          const up = (shY - el[1]) / S;                       // 手肘比肩膀高多少（往上為正）
          const out = Math.abs(el[0] - hx) / S;               // 手肘張多開
          const wd = Math.hypot(wr[0] - hx, wr[1] - hy) / S;  // 手腕離頭
          const fold = (el[1] - wr[1]) / S;                   // 手腕比手肘高多少
          const s = Math.min(ramp(up, -0.45, -0.15), ramp(out, 0.45, 0.65), ramp(wd, near + 0.3, near), ramp(fold, 0, 0.15));
          return { s, t: `肘高${up.toFixed(1)}張${out.toFixed(1)}腕${wd.toFixed(1)}` };
        };
        const L = side(q(13), q(15)), R = side(q(14), q(16));
        const score = Math.min(L.s, R.s);
        return { score, info: { text: `抱頭（身體）${score.toFixed(2)}（左 ${L.t}，右 ${R.t}）` } };
      },
    };
  },
};
