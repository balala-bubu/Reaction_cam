// 觸發器：元氣彈——雙手張開、高舉過頭（手掌明顯比頭頂高）＝集氣；手一起用力往下／往旁邊揮＝丟出去
//   集氣（score）：兩隻手都張開（至少 3 根手指伸直）、手掌中心比額頭（點 10）高 ≥ 0.75 臉長、兩手分開（不碰在一起）。
//     手常常超出畫面上緣抓不到 → 身體模型備援（反應 trigger.all 要加 poseReady）：兩手肘比肩膀高、兩手腕比鼻子高 ≥ 1.1 肩寬、分開 ≥ 1 肩寬。
//   丟出去（info.push）：集氣中（或剛放掉 win 毫秒內）兩手中點 0.4 秒內移動 ≥ swing 個手掌長：
//     主要往下（往前丟的動作）＝砸向螢幕（aim k 0）；往旁邊＝往那個方向丟（k 1）。手掌變大 ≥ grow 倍也算砸向螢幕。
//     揮太快手不見、不見前已經在快速移動也算。
//   info.ball：兩手中間、指尖上方（x、y 乘畫面高度就是像素），r＝手掌長。
// 跟別的反應分開：
//   「雙手舉高 → Absolute Cinema」手在頭兩側、跟頭差不多高 → 這裡手要高過頭頂一大截（同時反應 priority 比較高）。
//   「雙手在頭上比大圈 → 螢光 O」兩手在頭頂碰在一起 → 這裡兩手指尖要分開 ≥ 0.95 臉長。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];
const TIPS = [[8, 6], [12, 10], [16, 14], [20, 18]];
const arrow = (a) => '→↘↓↙←↖↑↗'[(Math.round(Math.atan2(a.dy, a.dx) / (Math.PI / 4)) + 8) % 8];

export default {
  name: 'spiritBomb',
  needs: 'hands',
  fastHands: true,
  description: '元氣彈：雙手張開高舉過頭（明顯比頭頂高、兩手分開）＝集氣；兩手一起用力往下揮＝砸向螢幕、往旁邊揮＝往那邊丟（info.push、info.aim）；手超出畫面時用身體姿勢備援（反應要加 poseReady）',
  params: {
    swing: '揮多遠才算丟出去（幾個手掌長，0.4 秒內），預設 1.5',
    grow: '往鏡頭丟：0.4 秒內手掌變大幾倍，預設 1.35',
    window: '手放下後多久內揮出去還算（毫秒），預設 900',
  },
  create(params = {}) {
    const swing = params.swing ?? 1.5, grow = params.grow ?? 1.35, win = params.window ?? 900;
    let hist = [], lastCharge = -Infinity, ball = null;
    const reset = () => { hist = []; lastCharge = -Infinity; ball = null; };
    return {
      reset,
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1;
        let top = null, fh = 0;
        if (frame.face?.pts) { top = pt(frame.face.pts, 10, a); fh = dist(top, pt(frame.face.pts, 152, a)) || 0; }

        // ---- 手部：兩隻手都張開、舉過頭、分開 ----
        let handS = 0, hm = null, htxt = '';
        const hs = (frame.hands || []).map((h) => {
          const H = (i) => pt(h.pts, i, a);
          const w = H(0), palm = dist(w, H(9)) || 1e-6;
          let x = 0, y = 0;
          for (const i of PALM) { const q = H(i); x += q[0]; y += q[1]; }
          x /= 5; y /= 5;
          const ext = TIPS.filter(([t, p]) => dist(H(t), w) > dist(H(p), w) * 1.1).length;
          const tipY = Math.min(...[4, 8, 12, 16, 20].map((i) => H(i)[1]));
          const high = top && fh > 0 ? ramp((top[1] - y) / fh, 0.4, 0.75) : ramp(y, 0.3, 0.15);
          return { c: [x, y], palm, ext, high, tipY, tips: [8, 12, 16].map(H), s: Math.min(high, ramp(ext, 2, 3)) };
        }).sort((p, q) => q.s - p.s);
        if (hs.length >= 2) {
          const [h1, h2] = hs;
          const ref = fh || (h1.palm + h2.palm);
          let near = Infinity;
          for (const p of h1.tips) for (const q of h2.tips) near = Math.min(near, dist(p, q) / ref);
          handS = Math.min(h1.s, h2.s, ramp(near, 0.6, 0.95));
          hm = { c: [(h1.c[0] + h2.c[0]) / 2, (h1.c[1] + h2.c[1]) / 2], palm: (h1.palm + h2.palm) / 2, tipY: Math.min(h1.tipY, h2.tipY) };
          htxt = `手 ${handS.toFixed(2)}（舉高 ${Math.min(h1.high, h2.high).toFixed(2)}・分開 ${near.toFixed(1)}）`;
        } else htxt = `手 ${hs.length}/2`;

        // ---- 身體備援：手超出畫面上緣時 ----
        let poseS = 0, pm = null, ptxt = '';
        const P = frame.pose?.pts;
        if (P) {
          const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
          const vis = (i) => P[i * 4 + 3];
          const ls = q(11), rs = q(12), nose = q(0), e1 = q(13), e2 = q(14), w1 = q(15), w2 = q(16);
          const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
          const shY = (ls[1] + rs[1]) / 2;
          const high = (nose[1] - Math.max(w1[1], w2[1])) / S;   // 比較低的那隻手腕比鼻子高多少
          const elUp = (shY - Math.max(e1[1], e2[1])) / S;
          const d = Math.hypot(w1[0] - w2[0], w1[1] - w2[1]) / S;
          const lift = Math.min(e1[1] - w1[1], e2[1] - w2[1]) / S; // 手腕在手肘上面（手臂往上伸直）
          poseS = 0.95 * Math.min(ramp(high, 0.8, 1.1), ramp(elUp, 0.05, 0.3), ramp(d, 0.8, 1.05), ramp(lift, 0.2, 0.45), ramp(Math.min(vis(13), vis(14)), 0.2, 0.5));
          pm = { c: [(w1[0] + w2[0]) / 2, (w1[1] + w2[1]) / 2], palm: S * 0.35, tipY: Math.min(w1[1], w2[1]) - S * 0.35 };
          ptxt = `・身體 ${poseS.toFixed(2)}`;
        }

        const useHands = hm && handS >= poseS - 0.1;
        // 剛剛還在追手、這一格手不見了：先用「手不見」的規則判斷是不是揮太快（不要馬上換成身體，位置對不上）
        const lostHands = !hm && hist.length >= 2 && hist[hist.length - 1].src === 'h';
        const m = useHands ? hm : lostHands ? null : pm;
        const score = Math.max(handS, poseS);
        if (score >= 0.5 && m) { lastCharge = now; ball = { x: m.c[0], y: m.tipY, r: m.palm }; }

        let push = false, aim = null, moveTxt = '';
        if (m && (useHands || poseS > 0.2 || now - lastCharge <= win)) {
          if (hist.length && hist[hist.length - 1].src !== (useHands ? 'h' : 'p')) hist = []; // 換來源：位置對不上，重算
          hist.push({ t: now, x: m.c[0], y: m.c[1], palm: m.palm, src: useHands ? 'h' : 'p' });
          hist = hist.filter((p) => now - p.t <= 400);
          const o = hist[0];
          const dx = m.c[0] - o.x, dy = m.c[1] - o.y, d = Math.hypot(dx, dy);
          const ref = Math.max(o.palm, m.palm * 0.7);
          const charged = now - lastCharge <= win && ball;
          moveTxt = ` · 揮 ${(d / ref).toFixed(1)}`;
          if (charged && useHands && hist.length >= 2 && o.src === 'h' && m.palm >= o.palm * grow) { push = true; aim = { dx: 0, dy: 1, k: 0 }; }
          else if (charged && d / ref >= swing) {
            push = true;
            aim = dy > Math.abs(dx) * 0.8 ? { dx: dx / d, dy: dy / d, k: 0 } : { dx: dx / d, dy: dy / d, k: 1 };
          }
        } else if (hist.length >= 2 && now - lastCharge <= win && ball) {
          // 揮太快手不見了：不見之前已經在快速移動 → 算丟出去
          const o = hist[0], l = hist[hist.length - 1];
          const dx = l.x - o.x, dy = l.y - o.y, d = Math.hypot(dx, dy);
          if (d / o.palm >= swing * 0.5) { push = true; aim = dy > Math.abs(dx) * 0.8 ? { dx: dx / d, dy: dy / d, k: 0 } : { dx: dx / d, dy: dy / d, k: 1 }; }
          hist = [];
        } else hist = [];
        if (push) { lastCharge = -Infinity; hist = []; }
        const text = `元氣彈 ${score.toFixed(2)}（${htxt}${ptxt}${moveTxt}）${push ? ` · 丟出去${aim.k < 0.5 ? '（往螢幕）' : arrow(aim)}` : ''}`;
        return { score, info: { text, ball, push, aim } };
      },
    };
  },
};
