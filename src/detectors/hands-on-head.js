// 觸發器：雙手放在頭上 / 抱頭（驚嚇、崩潰）
// 用臉當尺：以兩眼中點為原點、臉長（額頭到下巴）為單位，看每隻手的手掌中心在哪裡。
//   往上 -0.2 ~ 1.5 個臉長（耳朵高度到頭頂上方；抱頭時手掌常在耳後、太陽穴、後腦）、
//   左右 1.3 個臉長以內（手在頭後面時常常超出臉的邊緣）→ 這隻手「在頭上」
// 兩隻手都在 → 滿分。只抓到一隻手 → 最多 oneHand 分（預設 0.75）：
//   抱頭時手藏在頭後面、手指埋在頭髮裡，模型常常只抓得到一隻手，所以一隻手也給分，
//   但反應那邊會要求嘴巴張得更大，避免「抓頭講話」誤觸。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];

export default {
  name: 'handsOnHead',
  needs: 'hands',
  description: '雙手放在頭上（抱頭）',
  params: { minHands: '要幾隻手才算滿分，預設 2', oneHand: '只抓到一隻手時最高分，預設 0.75' },
  create({ minHands = 2, oneHand = 0.75 } = {}) {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        if (!f) return { score: 0, info: { text: '抱頭 —（沒看到臉）' } };
        const P = (i) => pt(f.pts, i, a);
        const top = P(10), chin = P(152), eo = P(33), ei = P(263);
        const fh = dist(top, chin) || 1;
        const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh; // 往上
        const rx = -uy, ry = ux;                                          // 往旁邊
        const cx = (eo[0] + ei[0]) / 2, cy = (eo[1] + ei[1]) / 2;
        const pos = [];
        const per = (frame.hands || []).map((h) => {
          let x = 0, y = 0;
          for (const i of PALM) { const q = pt(h.pts, i, a); x += q[0]; y += q[1]; }
          x /= PALM.length; y /= PALM.length;
          const up = ((x - cx) * ux + (y - cy) * uy) / fh;
          const side = Math.abs((x - cx) * rx + (y - cy) * ry) / fh;
          pos.push(`上${up.toFixed(1)}旁${side.toFixed(1)}`);
          return Math.min(ramp(up, -0.45, -0.2), ramp(up, 1.8, 1.5), ramp(side, 1.8, 1.3));
        }).sort((p, q) => q - p);
        const h1 = per[0] || 0, h2 = per[1] || 0;
        const score = minHands >= 2 ? Math.max(0.8 * h2 + 0.2 * h1, oneHand * h1) : h1;
        const n = per.filter((v) => v > 0.5).length;
        return { score, info: { text: `抱頭 ${n}/${minHands} 手${pos.length ? `（${pos.join('，')}）` : ''}` } };
      },
    };
  },
};
