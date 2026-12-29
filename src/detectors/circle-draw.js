// 觸發器：一手比兩指（食指＋中指伸直、其他收起）停住，另一手在旁邊畫圈
// 用位置追兩隻手（不看左右標籤）；畫圈＝食指尖繞最近軌跡的中心累積角度，同一個方向 ≥ turns 圈就成立。
// 成立後要停下來 restMs 才能再算下一次（不然一直畫會消失又馬上回來）。
import { ramp, dist, pt } from '../lib/math.js';

const WINDOW = 2200; // 看最近幾毫秒的軌跡
const LOST = 500;    // 手糊掉、漏抓多久內還算同一隻

export function twoFinger(P) {
  const w = P(0), reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
  return Math.min(ramp(reach(8, 6), 1.0, 1.1), ramp(reach(12, 10), 1.0, 1.1), ramp(reach(16, 14), 1.25, 1.05), ramp(reach(20, 18), 1.25, 1.05));
}

// 軌跡繞了幾圈（同方向）；半徑太小或來回亂晃＝0
export function turnsOf(hist) {
  if (hist.length < 5) return 0;
  let best = 0;
  // 從不同起點開始看，避免畫圈前「把手移過去」那一段把中心拉歪
  for (let s = 0; s <= hist.length - 5; s += 2) {
    const H = hist.slice(s);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, palm = 0;
    for (const p of H) { x0 = Math.min(x0, p.tip[0]); x1 = Math.max(x1, p.tip[0]); y0 = Math.min(y0, p.tip[1]); y1 = Math.max(y1, p.tip[1]); palm += p.palm; }
    palm /= H.length;
    const rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    if (Math.min(rx, ry) < 0.35 * palm || Math.min(rx, ry) < 0.35 * Math.max(rx, ry)) continue; // 太小、或只是左右／上下揮
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let net = 0, sum = 0, prev = null;
    for (const p of H) {
      const dx = (p.tip[0] - cx) / rx, dy = (p.tip[1] - cy) / ry;
      if (Math.hypot(dx, dy) < 0.35) continue; // 靠近中心的點角度不準
      const a = Math.atan2(dy, dx);
      if (prev != null) { let d = a - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; net += d; sum += Math.abs(d); }
      prev = a;
    }
    if (sum > 0 && Math.abs(net) / sum >= 0.75) best = Math.max(best, Math.abs(net) / (2 * Math.PI));
  }
  return best;
}

export default {
  name: 'circleDraw',
  needs: 'hands',
  fastHands: true,
  description: '一手比兩指停住、另一手畫圈（同一個方向約一圈）；成立後要停一下才能再觸發',
  params: { turns: '要畫幾圈，預設 1', restMs: '再次觸發前要停多久，預設 500' },
  create(params = {}) {
    let tracks = [], firedAt = -1e9, spent = false, calmSince = null;
    return {
      reset() { tracks = []; firedAt = -1e9; spent = false; calmSince = null; },
      update(frame, now) {
        const a = frame.aspect || 1, need = params.turns ?? 1;
        const hs = (frame.hands || []).map((h) => {
          const P = (i) => pt(h.pts, i, a), w = P(0), m = P(9);
          return { t: now, tip: P(8), c: [(w[0] + m[0]) / 2, (w[1] + m[1]) / 2], palm: dist(w, m) || 1e-3, two: twoFinger(P) };
        });
        tracks = tracks.filter((k) => now - k.last.t <= LOST);
        // 最近的先配對；配不到的開新的一條
        const pairs = [];
        for (const k of tracks) for (const h of hs) pairs.push({ k, h, d: dist(k.last.c, h.c) });
        pairs.sort((x, y) => x.d - y.d);
        const usedK = new Set(), usedH = new Set();
        for (const { k, h, d } of pairs) {
          if (usedK.has(k) || usedH.has(h) || d > Math.max(0.2, h.palm * 3)) continue;
          usedK.add(k); usedH.add(h); k.last = h; k.hist.push(h);
        }
        for (const h of hs) if (!usedH.has(h)) tracks.push({ last: h, hist: [h] });
        for (const k of tracks) k.hist = k.hist.filter((p) => now - p.t <= WINDOW);

        let turns = 0, hold = 0;
        for (const H of tracks) {
          const rec = H.hist.filter((p) => now - p.t <= 700);
          if (rec.length < 3) continue;
          const two = rec.reduce((s, p) => s + p.two, 0) / rec.length;
          const far = Math.max(...rec.map((p) => dist(p.c, H.last.c))) / H.last.palm;
          const q = Math.min(ramp(two, 0.35, 0.65), ramp(far, 1.0, 0.6)); // 比兩指＋停住
          hold = Math.max(hold, q);
          if (q < 0.5) continue;
          for (const M of tracks) if (M !== H) turns = Math.max(turns, turnsOf(M.hist));
        }
        if (spent) {
          // 停下來（最近 0.35 秒每隻手的指尖幾乎沒動，或手放下了）restMs 才重新上膛
          const calm = tracks.every((k) => { const r = k.hist.filter((p) => now - p.t <= 350); return r.every((p) => dist(p.tip, k.last.tip) < 0.35 * k.last.palm); });
          if (calm) { calmSince ??= now; if (now - calmSince >= (params.restMs ?? 500)) { spent = false; for (const k of tracks) k.hist = [k.last]; } } else calmSince = null;
        } else if (turns >= need) { firedAt = now; spent = true; calmSince = null; }

        const score = now - firedAt <= 300 ? 1 : spent ? 0 : 0.5 * Math.min(1, turns / need);
        return { score, info: { text: `兩指 ${hold.toFixed(2)} · 畫圈 ${turns.toFixed(1)}/${need} 圈${spent ? '（停一下再畫）' : hs.length < 2 ? `（看到 ${hs.length} 隻手）` : ''}` } };
      },
    };
  },
};
