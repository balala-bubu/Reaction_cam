// 觸發器：彈響指（一次性的「事件」，不是維持住的姿勢）
//
// 手部偵測一秒只有 7~15 次，看不到彈指那 50 毫秒的動作，所以分兩段認：
//   1. 準備動作：拇指指尖貼著中指指尖（捏住）— 彈之前通常會停一下，看得到
//   2. 「啪」：麥克風聽到一聲短促的響聲（audio-mixer.js 的 clicks）
// 捏住後 1.5 秒內聽到「啪」→ 算一次響指。拍手、敲桌子沒有捏的動作，不會誤觸。
// 設定「不用聽聲音」時（例如 Meet 把麥克風關了）：捏住 → 0.5 秒內鬆開而且中指彎下去，也算。
// 成立後分數維持 0.6 秒（讓引擎的「維持時間」能通過），之後歸零。
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'snap',
  needs: 'hands',
  usesAudio: true,
  event: true, // 一次性事件：引擎不套「維持時間」
  description: '彈響指：拇指捏中指 → 聽到「啪」（或鬆開）',
  params: {
    window: '捏住之後多久內聽到「啪」都算（毫秒），預設 1500',
    latch: '成立後分數維持多久（毫秒），預設 600',
  },
  create(params = {}) {
    const win = params.window ?? 1500;
    const latch = params.latch ?? 600;
    let pinchAt = -1e9, pinchMax = 0, lastHandAt = -1e9, seenClick = null, firedAt = -1e9, lastPinch = 0;
    return {
      update(frame, now = performance.now(), cfg = {}) {
        const a = frame.aspect || 1;
        let pinch = 0, after = 0;
        for (const h of frame.hands || []) {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0);
          const size = dist(w, P(9)) || 1;
          // 捏：拇指尖（4）跟中指尖（12）靠在一起
          const touch = ramp(dist(P(4), P(12)) / size, 0.55, 0.28);
          // 中指要是彎的（指尖沒有伸到最遠），避免張開手掌剛好重疊
          const notFlat = ramp(dist(P(12), w) / (dist(P(10), w) || 1), 1.25, 1.05);
          pinch = Math.max(pinch, Math.min(touch, notFlat));
          // 彈完：中指打到掌心（指尖靠近手腕這側）、拇指跟中指分開
          const midCurled = ramp(dist(P(12), w) / (dist(P(10), w) || 1), 1.0, 0.8);
          const apart = ramp(dist(P(4), P(12)) / size, 0.45, 0.7);
          after = Math.max(after, Math.min(midCurled, apart));
        }
        if ((frame.hands || []).length) lastHandAt = now;
        if (pinch > 0.6) { pinchAt = now; pinchMax = pinch; }

        const needSound = cfg.needSound !== false;
        let event = false;
        if (needSound) {
          const c = frame.audio?.lastAt ?? -1e9;
          // 新的「啪」，而且前 1.5 秒內有捏住（或聽到時剛好看到彈完的手）
          if (c !== seenClick && c > firedAt + 300) {
            seenClick = c;
            const fresh = now - c < 700;
            if (fresh && c - pinchAt < win && c - pinchAt > -250) event = true;
            else if (fresh && after > 0.6 && now - lastHandAt < 300 && c - pinchAt < win * 2) event = true;
          }
        } else if (lastPinch > 0.6 && pinch < 0.25 && after > 0.4 && now - pinchAt < 500) {
          event = true;
        }
        lastPinch = pinch;
        if (event) { firedAt = now; pinchAt = -1e9; }

        const latched = now - firedAt < latch;
        // 沒成立時顯示「捏」的程度（最多 0.5），讓面板看得出手勢有沒有被認到
        const score = latched ? 1.2 : pinch * 0.5;
        const ago = frame.audio && frame.audio.lastAt > 0 ? Math.round((now - frame.audio.lastAt) / 100) / 10 : null;
        const text = `捏 ${pinch.toFixed(2)}` + (needSound ? ` · 啪 ${ago == null ? '還沒聽到' : ago < 60 ? ago + ' 秒前' : '很久以前'}` : ' · 不用聽聲音')
          + ((frame.hands || []).length ? '' : '（沒看到手）');
        return { score, info: { text } };
      },
      reset() { pinchAt = -1e9; firedAt = -1e9; lastPinch = 0; },
    };
  },
};
