// 觸發器：沒有手在臉前面或下巴以下（抱頭閉嘴用來排除比槍、比手勢）
// 手藏在頭後面時，手部模型要嘛看不到手、要嘛只看到頭兩側或頭上露出來的手指；
// 只要有一隻看得到的手：掌心在臉前面、比下巴低（比槍、比手勢）、
// 離頭左右超過 1.2 個臉長或比頭頂高 0.8 個臉長以上（雙手舉高）→ 0 分。沒看到手 → 1 分。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];

export default {
  name: 'handsNotInFront',
  needs: 'hands',
  description: '看得到的手都貼在頭邊（不在臉前面、下巴以下、離頭很遠或舉很高）；沒看到手＝滿分',
  params: {},
  create() {
    return {
      update(frame) {
        const f = frame.face, a = frame.aspect || 1;
        const hands = frame.hands || [];
        if (!hands.length) return { score: 1, info: { text: '手不在前面 ✓（沒看到手）' } };
        if (!f) return { score: 1, info: { text: '手不在前面（沒看到臉）' } };
        const P = (i) => pt(f.pts, i, a);
        const top = P(10), chin = P(152), l = P(234), r = P(454);
        const fh = dist(top, chin) || 1;
        const cx = (l[0] + r[0]) / 2, halfW = Math.abs(r[0] - l[0]) / 2 || fh / 2;
        let worst = 1;
        for (const h of hands) {
          let x = 0, y = 0;
          for (const i of PALM) { const q = pt(h.pts, i, a); x += q[0]; y += q[1]; }
          x /= PALM.length; y /= PALM.length;
          const inFace = Math.min(ramp(Math.abs(x - cx) / halfW, 1.0, 0.75), ramp(y, top[1], top[1] + fh * 0.25), ramp(y, chin[1] + fh * 0.1, chin[1]));
          const below = ramp(y, chin[1] - fh * 0.1, chin[1] + fh * 0.2); // 掌心比下巴低
          const far = ramp(Math.abs(x - cx) / fh, 0.95, 1.2);             // 離頭很遠（舉手在頭兩側）
          const high = ramp(top[1] - y, fh * 0.5, fh * 0.8);              // 比頭頂高很多（舉高）
          worst = Math.min(worst, 1 - Math.max(inFace, below, far, high));
        }
        return { score: worst, info: { text: `手不在前面 ${worst.toFixed(2)}（${hands.length} 隻手）` } };
      },
    };
  },
};
