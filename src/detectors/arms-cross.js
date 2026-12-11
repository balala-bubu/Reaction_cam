// 觸發器：雙手前臂在胸前（或臉前）交叉成 X（比叉叉）—— 用身體姿勢模型
// 身體關鍵點：0 鼻子、11/12 肩膀、13/14 手肘、15/16 手腕。尺＝兩肩距離 S，左右方向＝左肩 → 右肩那條線。
//   手腕交叉：左手腕跑到右手腕的另一邊（沿肩膀方向量，平常是 +1 S 左右，交叉後變負的）
//   手肘分開：兩手肘還在各自那一邊（≥ 0.55 S）→ 前臂真的斜著交叉，不是兩手疊在一起
//   手腕比手肘高（前臂往上斜）：排除「雙手抱胸」（抱胸時手腕跟手肘差不多高）
//   高度：手腕中點在鼻子上方 0.3 S 到鼻子下方 1.7 S 之間（胸前、臉前都可以）
//   手腕要看得到（visibility ≥ 0.5；手在畫面外時模型亂猜）
// 跟「雙手交疊」的差別：交疊是兩手疊平、手腕沒交叉、手肘靠近身體。
import { ramp } from '../lib/math.js';

export default {
  name: 'armsCross',
  needs: 'pose',
  description: '雙手前臂在胸前交叉成 X（比叉叉），用身體姿勢模型；雙手抱胸不算',
  params: { cross: '手腕交叉多少（幾個肩寬）算滿分，預設 0.12' },
  create({ cross = 0.12 } = {}) {
    return {
      update(frame) {
        const P = frame.pose?.pts, a = frame.aspect || 1;
        if (!P) return { score: 0, info: { text: '❌ 比 X —（沒看到身體）' } };
        const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
        const vis = (i) => P[i * 4 + 3];
        const ls = q(11), rs = q(12), nose = q(0), e1 = q(13), e2 = q(14), w1 = q(15), w2 = q(16);
        const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
        const dx = (ls[0] - rs[0]) / S, dy = (ls[1] - rs[1]) / S; // 單位向量：右肩 → 左肩
        const along = (p, r) => ((p[0] - r[0]) * dx + (p[1] - r[1]) * dy) / S;
        const wc = along(w1, w2);  // 左手腕在右手腕的「左邊」多少：平常 +，交叉 −
        const ec = along(e1, e2);  // 手肘分開多少
        const lift = ((e1[1] + e2[1]) / 2 - (w1[1] + w2[1]) / 2) / S; // 手腕比手肘高多少
        const low = ((w1[1] + w2[1]) / 2 - nose[1]) / S;               // 手腕比鼻子低多少
        const near = Math.hypot(w1[0] - w2[0], w1[1] - w2[1]) / S;
        const v = Math.min(vis(15), vis(16));
        const score = Math.min(
          ramp(wc, 0.05, -cross), ramp(ec, 0.3, 0.55), ramp(lift, 0.1, 0.3),
          ramp(low, -0.55, -0.3), ramp(low, 2.0, 1.7), ramp(near, 1.3, 0.9), ramp(v, 0.3, 0.55),
        );
        return { score, info: { text: `❌ 比 X ${score.toFixed(2)}（交叉${(-wc).toFixed(2)}肘${ec.toFixed(1)}抬${lift.toFixed(1)}低${low.toFixed(1)}見${v.toFixed(1)}）` } };
      },
    };
  },
};
