// 觸發器：手指框出異世界
//   開始：兩手大拇指尖互碰、食指尖互碰（合成一個小菱形；實測四個指尖幾乎擠在一點）→ 「上膛」。
//   上膛後維持手指形狀把兩手拉開 → 四個指尖（左食指、右食指、右拇指、左拇指）圍成四邊形，分數＝框的品質。
//   結束：任何一隻手的拇指和食指捏起來、手放開甩掉、看不到兩隻手 → 分數 0（引擎 graceMs 後取消）。
//     品質低於 0.3 超過 lostMs 就解除上膛，要重新互碰才會再開始。
//   info.quad：四個角（長寬比修正過的座標，畫的時候 x、y 都乘畫面高度），順序：左食指、右食指、右拇指、左拇指。
//   info.ball：框的中心與大小（引擎靠它更新 live）。
// 尺：手掌長（手腕 0 → 中指根 9），取兩手比較大的那隻。
import { ramp, dist, pt } from '../lib/math.js';

// 四邊形是不是凸的（沒有交叉、沒有凹進去）
function convex(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9) continue;
    if (sign && Math.sign(cr) !== sign) return false;
    sign = Math.sign(cr);
  }
  return true;
}

export default {
  name: 'fingerFrame',
  needs: 'hands',
  fastHands: true, // 框要緊跟著手指
  description: '兩手拇指、食指尖互碰後拉開＝用四個指尖框出四邊形（info.quad）；拇指捏食指或手放開＝結束',
  params: {
    touch: '開始時指尖要多近（幾個手掌長）才算互碰，預設 0.4',
    lostMs: '框跑掉多久就要重新互碰才能再開始（毫秒），預設 600',
  },
  create(params = {}) {
    const touchD = params.touch ?? 0.4, lostMs = params.lostMs ?? 600;
    let armed = false, lastGood = -Infinity;
    return {
      reset() { armed = false; lastGood = -Infinity; },
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        let best = null;
        for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
          const m = [hs[i], hs[j]].map((h) => {
            const P = (k) => pt(h.pts, k, a);
            const w = P(0), palm = dist(w, P(9)) || 1e-6;
            const T = P(4), I = P(8);
            const open = ramp(dist(T, I) / palm, 0.12, 0.25); // 拇指沒有捏住食指
            const ext = ramp(dist(I, w) / (dist(P(6), w) || 1e-6), 0.75, 0.95); // 食指伸出來
            return { T, I, palm, open, ext };
          }).sort((p, q) => p.I[0] - q.I[0]); // 畫面左邊的手＝A
          const [A, B] = m;
          const pm = Math.max(A.palm, B.palm);
          const quad = [A.I, B.I, B.T, A.T];
          const dII = dist(A.I, B.I) / pm, dTT = dist(A.T, B.T) / pm;
          const touch = Math.min(ramp(dII, touchD * 1.8, touchD), ramp(dTT, touchD * 1.8, touchD), A.ext, B.ext);
          // 實測照片：互碰時四個指尖幾乎擠在同一點（每隻手的拇指、食指也很近），不能當成「捏住」；
          // 兩手指尖還靠在一起時不看捏，拉開之後才看
          const near = Math.min(ramp(dII, touchD * 2.5, touchD * 1.5), ramp(dTT, touchD * 2.5, touchD * 1.5));
          const openA = Math.max(A.open, near), openB = Math.max(B.open, near);
          const shape = Math.min(openA, openB, A.ext, B.ext);
          const ok = convex(quad) || (dII < touchD * 1.8 && dTT < touchD * 1.8);
          const q = ok ? shape : 0;
          if (!best || q > best.q) best = { q, touch, quad, pinch: Math.min(openA, openB) < 0.3 };
        }
        const q = best?.q ?? 0;
        if (best && best.touch >= 0.6) armed = true;
        if (armed && q >= 0.3) lastGood = now;
        if (armed && now - lastGood > lostMs) armed = false;
        const score = armed ? q : 0;
        let ball = null;
        if (best && armed && q >= 0.3) {
          const c = [0, 1].map((k) => best.quad.reduce((s, p) => s + p[k], 0) / 4);
          ball = { x: c[0], y: c[1], r: Math.max(dist(best.quad[0], best.quad[2]), dist(best.quad[1], best.quad[3])) / 2 };
        }
        const text = hs.length < 2 ? `看到 ${hs.length} 隻手` :
          `互碰 ${(best?.touch ?? 0).toFixed(2)} · 框 ${q.toFixed(2)}${armed ? ' · 已開始' : ''}${best?.pinch ? ' · 捏住' : ''}`;
        return { score, info: { text, ball, quad: ball ? best.quad : null } };
      },
    };
  },
};
