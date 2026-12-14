// 觸發器：雙手比 YA（✌️✌️）
// 每隻手：食指、中指伸直而且張開成 V（兩指方向夾角夠大或指尖分開），無名指、小指收起；拇指不管。
// 兩隻手都要比，分數取兩隻裡比較低的；兩手掌心要分開（排除十字印那種兩手疊在一起）。
// 維持時間交給反應的 holdMs（預設 1 秒）。
import { ramp, dist, pt } from '../lib/math.js';

export function vScore(P) {
  const w = P(0);
  const palm = dist(w, P(9)) || 1;
  const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
  const two = Math.min(ramp(reach(8, 6), 1.0, 1.1), ramp(reach(12, 10), 1.0, 1.1));
  const curled = Math.min(ramp(reach(16, 14), 1.25, 1.05), ramp(reach(20, 18), 1.25, 1.05));
  // 張開：食指（5→8）與中指（9→12）方向夾角，或兩個指尖的距離
  const a1 = Math.atan2(P(8)[1] - P(5)[1], P(8)[0] - P(5)[0]);
  const a2 = Math.atan2(P(12)[1] - P(9)[1], P(12)[0] - P(9)[0]);
  let ang = Math.abs(a1 - a2) * 180 / Math.PI; if (ang > 180) ang = 360 - ang;
  const spread = Math.max(ramp(ang, 7, 16), ramp(dist(P(8), P(12)) / palm, 0.4, 0.6));
  return Math.min(two, curled, spread);
}

export default {
  name: 'doubleV',
  needs: 'hands',
  description: '雙手比 YA（✌️✌️）：兩隻手都是食指＋中指張開成 V、無名指和小指收起；兩手要分開',
  params: {},
  create() {
    return {
      reset() {},
      update(frame) {
        const a = frame.aspect || 1;
        const hands = frame.hands || [];
        const list = hands.map((h) => {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0), m = P(9);
          return { s: vScore(P), c: [(w[0] + m[0]) / 2, (w[1] + m[1]) / 2], palm: dist(w, m) || 1 };
        }).sort((x, y) => y.s - x.s);
        if (list.length < 2) {
          const one = list[0]?.s ?? 0;
          return { score: 0, info: { text: `雙手 YA —（${list.length ? `只看到一隻手 ${one.toFixed(2)}` : '沒看到手'}）` } };
        }
        const [h1, h2] = list;
        const apart = ramp(dist(h1.c, h2.c) / ((h1.palm + h2.palm) / 2), 0.9, 1.3);
        const score = Math.min(h1.s, h2.s, apart);
        return { score, info: { text: `雙手 YA ${score.toFixed(2)}（${h1.s.toFixed(2)}／${h2.s.toFixed(2)}${apart < 0.5 ? '，兩手太近' : ''}）` } };
      },
    };
  },
};
