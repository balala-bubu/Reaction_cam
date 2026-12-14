// 觸發器：金屬爪——握拳，往下快速甩一下＝伸出爪子；再握拳往下甩一下＝收回。
// 配合持續型效果 claws（continuous）：
//   - 觸發器自己記「爪子伸出來了沒」（armed）。甩一下伸出 → 分數 1（一直維持，引擎就一直在 charge＝爪子留在手上）。
//   - 爪子伸出來時再甩一下 → armed 關掉、info.push（latch 300ms）→ 引擎 _release → fire 階段＝收回動畫。
//   - info.ball 一直給（引擎只在有 ball 時更新 live），info.hands＝這次的手部關鍵點，效果拿來把爪子黏在手上。
// 甩一下：同一隻手（看左右標籤）握拳保持穩定後，掌心在 0.3 秒內往下移動 ≥ swing 個手掌長，而且往下 > 左右的 1.3 倍。
//   甩的那一下手會糊、可能抓不到：只用有抓到的那幾格算。
// 兩隻手共用一個開關（任一隻手甩都會切換，兩隻手的爪子一起出來／收回）。
// 座標慣例跟其他觸發器一樣：x 乘過 aspect、單位是畫面高度。
import { ramp, dist, pt } from '../lib/math.js';

const WIN = 300;       // 往下甩要在多短時間內完成（毫秒）
const KEEP = 1400;     // 收回要看「停住→甩下→彈回」，歷史留長一點

// 0.10.4 甩一下（伸出、收回共用）：在歷史裡找 停住的起點 base → 往下最低點 peak（→ 收回還要彈回）
//   使用者：0.10.3 伸出太容易、收回太難 → 伸出也要先停住；收回放寬（停住 150ms 晃動 <0.5 掌、往下 ≥0.8×swing、
//   0.6 秒內回升 ≥35%、左右 <1 掌）。甩的那一下手常糊掉抓不到：peak 用「抓到的最低那格」就好。
function flickFrom(H, swing, back, prepareMs) {
  const cur = H[H.length - 1];
  const need = back ? swing * 0.8 : swing;
  for (let j = H.length - (back ? 2 : 1); j >= 0; j--) {
    const peak = H[j];
    if (cur.t - peak.t > (back ? 600 : 0)) break;
    for (let i = j - 1; i >= 0; i--) {
      const base = H[i];
      if (peak.t - base.t > (back ? 400 : WIN)) break;
      const sz = Math.max(base.s, peak.s);
      const drop = peak.y - base.y;
      if (drop < need * sz || Math.abs(peak.x - base.x) > drop * (back ? 0.8 : 0.6)) continue;
      if (back && (peak.y - cur.y < drop * 0.35 || Math.abs(cur.x - base.x) > sz)) continue;
      // base 之前要停住一下
      if (!back && (j - i < 2 || !H.slice(i + 1, j).some(s => s.y > base.y + drop * 0.15 && s.y < peak.y - drop * 0.1))) continue;
      const restMs = back ? 150 : prepareMs, tol = back ? 0.5 : 0.23;
      const rest = H.filter((s) => s.t < base.t && base.t - s.t <= restMs + 150);
      if (rest.length < 2 || base.t - rest[0].t < restMs) continue;
      if (rest.every((s) => s.fist >= 0.6 && Math.hypot(s.x - base.x, s.y - base.y) < sz * tol)) return true;
    }
  }
  return false;
}

const palmC = (P) => { let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { const q = P(i); x += q[0]; y += q[1]; } return [x / 5, y / 5]; };
// 握拳分數：四根手指尖都比手掌長近（離掌心）；不看拇指
export function fistPose(h, a = 1) {
  const P = (i) => pt(h.pts, i, a);
  const size = dist(P(0), P(9)) || 1;
  const c = palmC(P);
  const far = Math.max(...[8, 12, 16, 20].map((i) => dist(P(i), c)));
  return { fist: ramp(far / size, 0.95, 0.72), size, c };
}

export default {
  name: 'clawFlick',
  needs: 'hands',
  event: true,     // 甩的那一下才成立，不套維持時間
  fastHands: true, // 手部模型每次偵測都跑：甩很快，隔一次會漏掉
  description: '握拳停住一下再往下快速甩＝伸出金屬爪（一直留在手上）；爪子伸出時，握拳停住→往下甩→彈回＝收回（info.push；揮爪不會誤收）',
  params: {
    swing: '往下甩多遠才算（幾個手掌長，0.3 秒內），預設 0.9',
    gap: '兩次切換之間至少隔多久（毫秒），預設 700',
  },
  create(params = {}) {
    let armed = false, hist = {}, lastFlick = -1e9, pushAt = -1e9, lastPts = new Map(), info0 = '';
    const reset = () => { armed = false; hist = {}; lastFlick = -1e9; pushAt = -1e9; lastPts = new Map(); };
    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const swing = cfg.swing ?? params.swing ?? 0.9;
        const gap = params.gap ?? 700;
        const a = frame.aspect || 1;
        const hands = frame.hands || [];
        let best = 0, flicked = false, moved = 0;
        hands.forEach((h, k) => {
          const key = h.side && hands.filter(other => other.side === h.side).length === 1 ? h.side : String(k);
          const { fist, size, c } = fistPose(h, a);
          best = Math.max(best, fist);

          const stamp = h.sampleAt ?? h.pts;
          if (lastPts.get(key) === stamp) return;
          lastPts.set(key, stamp);
          const H = (hist[key] = (hist[key] || []).filter((s) => now - s.t <= KEEP));
          const prev = H.at(-1);
          if (prev && (now - prev.t > 180 || now < prev.t || Math.hypot(c[0]-prev.x, c[1]-prev.y) > 1.6 * Math.max(size, prev.s))) H.length = 0;
          if (fist < 0.6 || size < 0.025) { H.length = 0; return; }
          H.push({ x: c[0], y: c[1], s: size, t: now, fist });
          const cur = H[H.length - 1];
          // 伸出、收回都要「先停住再甩」，揮爪時手不會停住；收回另外要彈回（見 flickFrom）
          if (flickFrom(H, swing, armed, cfg.prepareMs ?? 240)) flicked = true;
          for (const s of H) {
            if (cur.t - s.t > WIN) continue;
            moved = Math.max(moved, (cur.y - s.y) / Math.max(s.s, cur.s));
          }
        });
        if (flicked && now - lastFlick >= gap) {
          lastFlick = now;
          armed = !armed;
          if (!armed) pushAt = now;
          hist = {}; // 回彈的那一下不要再算一次
        }
        const push = !armed && now - pushAt < 300;
        info0 = `🗡 握拳 ${best.toFixed(2)} · 往下 ${moved.toFixed(1)} 掌${armed ? ' · 爪子伸出中' : ''}${push ? ' · 收回！' : ''}${hands.length ? '' : '（沒看到手）'}`;
        const h0 = hands[0];
        const c0 = h0 ? fistPose(h0, a).c : [0.5 * a, 0.5];
        return {
          score: armed ? 1 : 0,
          info: { text: info0, push, clawLen: cfg.clawLen, spread: cfg.spread, ball: { x: c0[0], y: c0[1], r: 0.02 }, hands, aspect: a },
        };
      },
    };
  },
};

