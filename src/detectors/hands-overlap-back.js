// 觸發器：雙手交疊、手背朝鏡頭（手部模型＋身體模型輔助）
// 兩手疊在一起時手部模型常常只抓到上面那隻 → 分數看「最像手背朝鏡頭、手指伸直、橫過胸口的那隻手」；
// 兩隻都抓到時，兩個手掌中心疊在一起，或有一隻手橫過胸口中線都算。
// 手背／手心：手腕 0 → 食指根 5、手腕 0 → 小指根 17 兩個向量的外積正負號 × 這是哪一隻手。
//   0.10.5（使用者真人照片）：手背朝鏡頭時手部模型的左右手標籤會標反（手背的輪廓跟另一隻手的手心一樣），
//   所以改成看「手腕接在哪條手臂上」：離身體模型的右手腕（16）近＝右手、左手腕（15）近＝左手；沒有身體才用標籤。
//   右手：手背朝鏡頭 → 外積 > 0；左手相反。側面（手刀）時外積接近 0 → 不算手背。
// 橫過胸口（0.10.5）：使用者的交疊是「手指疊在一起、手腕分開」，上面那隻手的手腕在自己那一側、指尖越過兩肩中線。
// 設定 needBack 關掉 → 不看手背手心。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];

export default {
  name: 'handsOverlapBack',
  needs: 'hands',
  description: '雙手交疊、手背朝鏡頭（手指伸直）；兩隻手都看到時掌心要疊在一起；反應設定 needBack 關掉就不看手背',
  params: {},
  create() {
    return {
      update(frame, now, cfg = {}) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        if (!hs.length) return { score: 0, info: { text: '交疊手背 —（沒看到手）' } };
        const needBack = cfg.needBack !== false;
        const B = frame.pose?.pts;
        const Q = (i) => [B[i * 4] * a, B[i * 4 + 1]];
        const body = B && Math.min(B[11 * 4 + 3], B[12 * 4 + 3]) > 0.3;
        const mid = body ? (Q(11)[0] + Q(12)[0]) / 2 : 0;
        const S = body ? dist(Q(11), Q(12)) || 0.3 : 0;
        const meas = hs.map((h) => {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0), palm = dist(w, P(9)) || 1e-6;
          const v5 = [P(5)[0] - w[0], P(5)[1] - w[1]], v17 = [P(17)[0] - w[0], P(17)[1] - w[1]];
          const sin = (v5[0] * v17[1] - v5[1] * v17[0]) / ((Math.hypot(...v5) * Math.hypot(...v17)) || 1e-6);
          let sign = 0, by = '標籤';
          if (B) {
            const dR = dist(w, Q(16)), dL = dist(w, Q(15));
            if (Math.min(dR, dL) < 2.5 * palm) { sign = dR < dL ? 1 : -1; by = '手臂'; }
          }
          if (!sign) sign = h.side === 'Left' ? 1 : h.side === 'Right' ? -1 : 0; // 沒身體才看標籤（'Left'＝真正的右手）
          const back = ramp(sin * sign, 0.1, 0.35);
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1e-6);
          const flat = Math.min(ramp(reach(8, 6), 0.8, 1.0), ramp(reach(12, 10), 0.8, 1.0)); // 手指伸直（不是握拳）
          let cx = 0, cy = 0; for (const i of PALM) { const q = P(i); cx += q[0]; cy += q[1]; }
          // 橫過胸口：指尖（8、12、16 平均）越過兩肩中線往另一邊
          let across = 1;
          if (body) {
            const tx = (P(8)[0] + P(12)[0] + P(16)[0]) / 3;
            const dir = Math.sign(mid - w[0]) || 1;
            across = ramp(((tx - mid) * dir) / S, -0.05, 0.1);
          }
          return { back, flat, across, by, palm, c: [cx / PALM.length, cy / PALM.length] };
        });
        let best = 0, bi = 0;
        meas.forEach((m, i) => { const s = Math.min(needBack ? m.back : 1, m.flat, meas.length >= 2 ? 1 : m.across); if (s > best) { best = s; bi = i; } });
        let overlap = 1;
        if (meas.length >= 2) {
          const [A, B] = meas;
          overlap = Math.max(ramp(dist(A.c, B.c) / Math.max(A.palm, B.palm), 1.3, 0.7), body ? Math.max(A.across, B.across) : 0);
        }
        const score = Math.min(best, overlap);
        const m = meas[bi];
        const text = `交疊手背 ${score.toFixed(2)}（${hs.length} 隻手，${needBack ? `手背${m.back.toFixed(2)}（看${m.by}）` : '不看手背'} 伸直${m.flat.toFixed(2)} 橫過${m.across.toFixed(2)}${meas.length >= 2 ? ` 疊${overlap.toFixed(2)}` : ''}）`;
        return { score, info: { text } };
      },
    };
  },
};
