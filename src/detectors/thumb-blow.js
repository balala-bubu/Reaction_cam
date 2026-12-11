// 觸發器：三檔——大拇指放進嘴巴吹氣（其他四指握拳），吹夠久之後拇指離開嘴巴 → info.push（拳頭變巨大）
//   分數 score：拇指尖（4）或拇指第一關節（3）貼近嘴巴中央 × 四指握起來；有鼓臉頰（cheekPuff）再加一點。
//   info.push：吹氣（分數 ≥ 0.4）累積 minBlow 毫秒以上，之後拇指離開嘴巴（分數 < 0.3）而且手還在畫面 → 一次。
//   info.ball：要放大的那隻手（拳頭中心 x,y、大小 r、手腕 wx,wy、手臂方向 ax,ay（手指 → 手腕往外）、open 手張開、pts 21 個手部點 [x,y,…]、t 偵測時間）。
//     長寬比修正過的座標：畫到畫布上都乘畫面高度。發射（變大）後一直跟著「離上次最近」的那隻手。
//   info.cheeks：兩邊臉頰的位置與大小（吹氣時臉頰鼓起來用）。
// 尺：臉長（額頭 10 → 下巴 152）。
import { ramp, dist, pt } from '../lib/math.js';

export default {
  name: 'thumbBlow',
  needs: 'hands',
  description: '三檔：大拇指放嘴巴吹氣（四指握拳）；吹夠久後拇指離開嘴巴＝info.push（拳頭變大）',
  params: {
    minBlow: '至少吹多久，拇指離開才算（毫秒），預設 600',
    window: '吹氣停下後多久內離開嘴巴還算（毫秒），預設 1200',
  },
  create(params = {}) {
    const minBlow = params.minBlow ?? 600, win = params.window ?? 1200;
    let blowStart = null, lastBlow = -Infinity, last = null;
    return {
      reset() { blowStart = null; lastBlow = -Infinity; last = null; },
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1, f = frame.face;
        const hs = (frame.hands || []).map((h) => {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0), m9 = P(9);
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1e-6);
          const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
          const fist = Math.min(...fingers.map(([t, p]) => ramp(reach(t, p), 1.2, 0.98)));
          const open = Math.min(...fingers.map(([t, p]) => ramp(reach(t, p), 1.0, 1.15)));
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let i = 0; i < 21; i++) { const q = P(i); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
          const d = [w[0] - m9[0], w[1] - m9[1]], dl = Math.hypot(d[0], d[1]) || 1e-6;
          const pts = []; for (let i = 0; i < 21; i++) pts.push(...P(i));
          return { P, pts, w, fist, open, c: [(x0 + x1) / 2, (y0 + y1) / 2], r: Math.max(x1 - x0, y1 - y0) / 2, ax: d[0] / dl, ay: d[1] / dl };
        });
        let score = 0, best = null, cheeks = null, puff = 0;
        if (f) {
          const F = (i) => pt(f.pts, i, a);
          const fh = dist(F(10), F(152)) || 1;
          const m = [(F(13)[0] + F(14)[0]) / 2, (F(13)[1] + F(14)[1]) / 2];
          puff = f.blend?.cheekPuff || 0;
          cheeks = [F(205), F(425)].map((c) => ({ x: c[0], y: c[1], r: fh * 0.17 }));
          for (const h of hs) {
            const d = Math.min(dist(h.P(4), m), dist(h.P(3), m)) / fh;
            const s = Math.min(ramp(d, 0.22, 0.09), h.fist) * (0.85 + 0.15 * ramp(puff, 0.05, 0.3));
            if (s > score) { score = s; best = h; }
          }
        }
        // 吹氣累積
        let push = false;
        if (score >= 0.4) { blowStart ??= now; lastBlow = now; }
        else if (blowStart != null) {
          if (score < 0.3 && hs.length && lastBlow - blowStart >= minBlow && now - lastBlow <= win) push = true;
          if (push || now - lastBlow > win) blowStart = null;
        }
        // 要放大的手：有在吹的那隻；沒有就找離上次最近的
        let h = best;
        if (!h && hs.length && last) h = hs.reduce((b, x) => (dist(x.c, last) < dist(b.c, last) ? x : b));
        if (!h && hs.length === 1) h = hs[0];
        const ball = h ? { x: h.c[0], y: h.c[1], r: h.r, wx: h.w[0], wy: h.w[1], ax: h.ax, ay: h.ay, open: h.open, pts: h.pts, t: now } : null;
        if (h) last = h.c;
        const blown = blowStart != null ? now - blowStart : 0;
        const text = `三檔吹氣 ${score.toFixed(2)}${blown ? `（${(blown / 1000).toFixed(1)} 秒）` : ''}${f ? ` · 鼓臉頰 ${puff.toFixed(2)}` : '（沒看到臉）'}${push ? ' · 變大！' : ''}${hs.length ? '' : '（沒看到手）'}`;
        return { score, info: { text, ball, cheeks, push } };
      },
    };
  },
};
