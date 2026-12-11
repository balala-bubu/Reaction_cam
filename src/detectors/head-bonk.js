// 觸發器：手（拳頭或手掌都可以）從頭上快速往下敲到自己的頭頂／額頭（敲頭 → 頭被壓扁）
// 用臉當尺：額頭點 10 當原點、臉長 fh（10 → 152）當單位，量手掌中心「比額頭高多少」up、「離臉中線多遠」side。
//   敲：同一隻手 0.35 秒內從 up ≥ 0.35 往下掉 ≥ drop 個臉長（往下 > 左右的 1.2 倍），落在頭上（up −0.3～0.9、side ≤ 0.8）
//   停住：下一次偵測手沒有繼續往下穿過臉（往下 < 0.15 臉長），或手被頭擋住／糊掉抓不到 → 成立
//         （這樣「舉高的手放下來經過臉前面」不會被當成敲頭）
// 成立後分數 1 維持 latch 毫秒（持續型效果 headSquash 靠這段時間播完），info.ball／info.head 一直給臉的位置。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];
const WIN = 350;

export default {
  name: 'headBonk',
  needs: 'hands',
  event: true,
  fastHands: true, // 敲很快，手部模型每次都要跑
  description: '手從頭上快速往下敲到頭頂（拳頭、手掌都可以），敲到停住才算；成立後分數維持 latch 毫秒',
  params: { drop: '0.35 秒內至少往下多少（幾個臉長），預設 0.35', latch: '成立後分數維持多久（毫秒），預設 2500' },
  create(params = {}) {
    let hist = {}, pending = null, hitAt = -1e9, lastPts = new Map(), maxDrop = 0;
    const reset = () => { hist = {}; pending = null; hitAt = -1e9; lastPts = new Map(); };
    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const drop = cfg.drop ?? params.drop ?? 0.35;
        const latch = params.latch ?? 2500;
        const f = frame.face, a = frame.aspect || 1;
        const hands = frame.hands || [];
        let head = null;
        if (f) {
          const F = (i) => pt(f.pts, i, a);
          const top = F(10), chin = F(152), l = F(234), r = F(454);
          const fh = dist(top, chin) || 1;
          head = { top, chin, l, r, fh };
          const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh, rx = -uy, ry = ux;
          const seen = new Set();
          hands.forEach((h, k) => {
            const key = h.side || String(k);
            seen.add(key);
            if (lastPts.get(key) === h.pts) return;
            lastPts.set(key, h.pts);
            let x = 0, y = 0;
            for (const i of PALM) { const p = pt(h.pts, i, a); x += p[0]; y += p[1]; }
            x /= 5; y /= 5;
            const up = ((x - top[0]) * ux + (y - top[1]) * uy) / fh;
            const side = ((x - top[0]) * rx + (y - top[1]) * ry) / fh;
            // 有一下在等「停住」：看這隻手有沒有繼續往下
            if (pending && pending.key === key) {
              const ok = pending.up - up < 0.15 && up > -0.45;
              pending = null;
              if (ok) hitAt = now;
            }
            const H = (hist[key] = (hist[key] || []).filter((s) => now - s.t <= WIN));
            H.push({ up, side, t: now });
            const inHead = up > -0.3 && up < 0.9 && Math.abs(side) < 0.8;
            for (const s of H) {
              const d = s.up - up;
              maxDrop = Math.max(maxDrop * 0.98, d);
              if (inHead && s.up >= 0.35 && d >= drop && d > Math.abs(s.side - side) * 1.2 && now - hitAt > latch) {
                pending = { key, up, t: now };
                hist[key] = [];
                break;
              }
            }
          });
          // 手不見了（被頭擋住、敲的時候糊掉）→ 算敲到
          if (pending && (!seen.has(pending.key) || now - pending.t > 250)) {
            if (!seen.has(pending.key)) hitAt = now;
            pending = null;
          }
        }
        const on = now - hitAt < latch;
        const score = on ? 1 : 0;
        let ball;
        if (head) {
          const cx = (head.l[0] + head.r[0]) / 2, cy = (head.top[1] + head.chin[1]) / 2;
          ball = { x: cx, y: cy, r: head.fh / 2 };
        }
        return {
          score,
          info: {
            text: `🤕 敲頭 往下${maxDrop.toFixed(2)}臉${on ? ' · 敲到！' : ''}${f ? (hands.length ? '' : '（沒看到手）') : '（沒看到臉）'}`,
            ball, head, hitAt,
          },
        };
      },
    };
  },
};
