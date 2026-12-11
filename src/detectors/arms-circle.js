// 觸發器：雙手在頭上圍成一個大圈（比 O）—— 主要用身體姿勢模型，手部模型有抓到時當備援
// 身體關鍵點：0 鼻子、11/12 肩膀、13/14 手肘、15/16 手腕（每點 x, y, z, visibility）。尺＝兩肩距離 S。
//   手腕舉高：兩手腕中點比鼻子高 ≥ 0.9 S（頭頂大約在鼻子上 0.6～0.7 S）
//   手腕靠近：兩手腕距離 ≤ 0.7 S 滿分，1.2 S 以外 0（手在頭頂碰在一起）
//   手肘張開：兩手肘都在肩膀外側（離身體中線 ≥ 0.7 S）；手腕比自己的手肘高 ≥ 0.6 S，而且不低於肩膀太多 → 手臂圍成圈
//   手肘要看得到（手腕常常超出畫面上緣，模型會用猜的，所以手腕的 visibility 只輕輕要求）
// 手部備援：兩隻手的手掌都在額頭以上、左右不超出臉太多，指尖互相靠近（≤ 0.6 臉長）。
// 跟「雙手舉高 Absolute Cinema」的差別：那個是兩手分開在頭兩側；這個是手在頭頂碰在一起。
import { ramp, dist, pt } from '../lib/math.js';

const PALM = [0, 5, 9, 13, 17];

export default {
  name: 'armsCircle',
  needs: 'pose',
  description: '雙手在頭上圍成大圈（比 O），用身體姿勢模型；有抓到手時手部模型也幫忙判斷',
  params: { close: '兩手腕多近（幾個肩寬）算滿分，預設 0.7；close + 0.5 以外為 0' },
  create({ close = 0.7 } = {}) {
    return {
      update(frame) {
        const a = frame.aspect || 1;
        let poseS = 0, txt = '沒看到身體';
        const P = frame.pose?.pts;
        if (P) {
          const q = (i) => [P[i * 4] * a, P[i * 4 + 1]];
          const vis = (i) => P[i * 4 + 3];
          const ls = q(11), rs = q(12), nose = q(0), e1 = q(13), e2 = q(14), w1 = q(15), w2 = q(16);
          const S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.3;
          const mx = (ls[0] + rs[0]) / 2, shY = (ls[1] + rs[1]) / 2;
          const high = (nose[1] - (w1[1] + w2[1]) / 2) / S;
          const d = Math.hypot(w1[0] - w2[0], w1[1] - w2[1]) / S;
          const out = Math.min(Math.abs(e1[0] - mx), Math.abs(e2[0] - mx)) / S;
          const elUp = (shY - Math.max(e1[1], e2[1])) / S; // 比較低的那個手肘比肩膀高多少
          // 0.11.2：兩隻手腕都要比自己的手肘高（前臂往上圍）——使用者照片：鏡頭在下面、手在臉前面，被當成比 O
          const lift = Math.min(e1[1] - w1[1], e2[1] - w2[1]) / S;
          const v = Math.min(vis(13), vis(14));
          poseS = Math.min(ramp(lift, 0.35, 0.6), ramp(high, 0.5, 0.9), ramp(d, close + 0.5, close), ramp(out, 0.5, 0.7), ramp(elUp, -0.45, -0.1), ramp(v, 0.2, 0.5), ramp(Math.min(vis(15), vis(16)), 0.05, 0.2));
          txt = `抬${lift.toFixed(1)}高${high.toFixed(1)}距${d.toFixed(1)}肘張${out.toFixed(1)}肘高${elUp.toFixed(1)}`;
        }
        // 手部備援：兩隻手都在頭上、指尖碰在一起
        let handS = 0;
        const f = frame.face, hs = frame.hands || [];
        if (f && hs.length >= 2) {
          const F = (i) => pt(f.pts, i, a);
          const top = F(10), chin = F(152);
          const fh = dist(top, chin) || 1;
          const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh;
          const rx = -uy, ry = ux;
          const per = hs.slice(0, 2).map((h) => {
            const H = (i) => pt(h.pts, i, a);
            let x = 0, y = 0;
            for (const i of PALM) { const p = H(i); x += p[0]; y += p[1]; }
            x /= 5; y /= 5;
            const up = ((x - top[0]) * ux + (y - top[1]) * uy) / fh;        // 從額頭往上量
            const side = Math.abs((x - top[0]) * rx + (y - top[1]) * ry) / fh;
            return { s: Math.min(ramp(up, -0.15, 0.1), ramp(side, 1.6, 1.15)), tips: [8, 12, 16].map(H) };
          });
          let near = Infinity;
          for (const p of per[0].tips) for (const r of per[1].tips) near = Math.min(near, dist(p, r) / fh);
          handS = Math.min(per[0].s, per[1].s, ramp(near, 0.9, 0.6));
        }
        const score = Math.max(poseS, handS);
        return { score, info: { text: `⭕ 比 O ${score.toFixed(2)}（身體 ${txt}${hs.length >= 2 ? `，手 ${handS.toFixed(2)}` : ''}）` } };
      },
    };
  },
};
