// 觸發器：只挑一邊眉毛。
// 分數 0~1 以上：0 = 兩邊眉毛一樣高；1 ≈ 明顯只挑一邊。
// 做法：兩路證據都要同意才算（避免說話、轉頭時誤觸）
//   geo  ── 幾何：沿著「下巴→額頭」方向量眉毛到上眼皮的距離，除以兩眼外角距離（不怕歪頭、遠近），
//           再減掉自己平常的基準值（自動校準），左右相減。
//   blend ── MediaPipe 表情係數 browOuterUpLeft / Right 的差，也減掉自己平常的差。
//   分數 = √(geo × blend)；兩路說的方向（哪一邊）不一致就打對摺；
//   eye  ── 眼睛開合：挑眉那一邊的眼睛通常會睜大一點（另一邊常常眯一點）。
//           兩眼開合的左右差跟眉毛同方向 → 加分（最多 ×1.25）；
//           但如果其中一眼幾乎閉上（眨單眼），眉毛高低差是假的 → 大幅降分。
//   頭轉太側時降分；最後取最近 2 次的平均，濾掉單幀抖動又不拖慢反應。
const R_BROW = [70, 63, 105, 66, 107];
const L_BROW = [300, 293, 334, 296, 336];
const R_EYE_TOP = 159, L_EYE_TOP = 386;
const R_EYE_BOT = 145, L_EYE_BOT = 374;
const R_EYE_OUT = 33, L_EYE_OUT = 263;
const FOREHEAD = 10, CHIN = 152, NOSE = 1;

export default {
  name: 'oneBrowRaise',
  needs: 'face',
  description: '只挑一邊眉毛（另一邊不動）',
  params: {
    geoFull: '眉毛抬高多少（相對兩眼距離）算滿分，預設 0.06',
    blendFull: '表情係數左右差多少算滿分，預設 0.35',
    eyeFull: '兩眼開合差多少（相對兩眼距離）算滿分，預設 0.03',
  },
  create({ geoFull = 0.06, blendFull = 0.35, eyeFull = 0.03 } = {}) {
    let base = null;   // { l, r } 平常的眉眼距離
    let warm = [];     // 前幾幀用來建立基準
    let recent = [];   // 最近 2 次的分數（取平均）
    let last = { score: 0 };

    function measure(face) {
      const p = face.pts, a = face.aspect || 1;
      const P = (i) => [p[i * 3] * a, p[i * 3 + 1]];
      const f = P(FOREHEAD), c = P(CHIN);
      let ux = f[0] - c[0], uy = f[1] - c[1];
      const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      const eo = P(R_EYE_OUT), ei = P(L_EYE_OUT);
      const iod = Math.hypot(eo[0] - ei[0], eo[1] - ei[1]) || 1;
      const side = (brow, eyeTop) => {
        let bx = 0, by = 0;
        for (const i of brow) { const q = P(i); bx += q[0]; by += q[1]; }
        bx /= brow.length; by /= brow.length;
        const e = P(eyeTop);
        return ((bx - e[0]) * ux + (by - e[1]) * uy) / iod;
      };
      // 轉頭程度：鼻尖偏離兩眼中點多少（相對兩眼距離），0 = 正對
      const n = P(NOSE), mx = (eo[0] + ei[0]) / 2, my = (eo[1] + ei[1]) / 2;
      const vx = (ei[0] - eo[0]) / iod, vy = (ei[1] - eo[1]) / iod;
      const yaw = Math.abs((n[0] - mx) * vx + (n[1] - my) * vy) / iod;
      // 眼睛開合：上眼皮到下眼皮的距離（同樣沿著臉的上下方向）
      const open = (t, d) => { const A = P(t), B = P(d); return ((A[0] - B[0]) * ux + (A[1] - B[1]) * uy) / iod; };
      const b = face.blend || {};
      return {
        r: side(R_BROW, R_EYE_TOP), l: side(L_BROW, L_EYE_TOP), yaw,
        bd: (b.browOuterUpLeft || 0) - (b.browOuterUpRight || 0),
        ed: open(L_EYE_TOP, L_EYE_BOT) - open(R_EYE_TOP, R_EYE_BOT),
        blinkL: b.eyeBlinkLeft || 0, blinkR: b.eyeBlinkRight || 0,
      };
    }

    return {
      update(frame) {
        const face = frame.face;
        if (!face) { last = { score: 0, info: { face: false } }; return last; }
        const m = measure(face);
        if (!base) {
          warm.push(m);
          if (warm.length >= 15) {
            const avg = (k) => warm.reduce((s, v) => s + v[k], 0) / warm.length;
            base = { l: avg('l'), r: avg('r'), bd: avg('bd'), ed: avg('ed') };
            warm = [];
          }
          last = { score: 0, info: { face: true, calibrating: true } };
          return last;
        }
        const dl = m.l - base.l, dr = m.r - base.r;
        const gSigned = (dl - dr) / geoFull;
        const bSigned = (m.bd - base.bd) / blendFull;
        const geo = Math.abs(gSigned), blend = Math.abs(bSigned);
        let raw = Math.sqrt(geo * blend);
        if (gSigned * bSigned < 0) raw *= 0.5;                 // 兩路說的是不同邊
        const eSigned = (m.ed - base.ed) / eyeFull;
        const eye = Math.abs(eSigned);
        const wink = Math.abs(m.blinkL - m.blinkR) > 0.4 && Math.max(m.blinkL, m.blinkR) > 0.5;
        if (wink) raw *= 0.2;                                   // 眨單眼：不算挑眉
        else if (eSigned * gSigned > 0) raw *= 1 + 0.25 * Math.min(1, eye); // 挑眉那邊眼睛也睜大 → 加分
        const turn = Math.max(0, Math.min(1, 1 - (m.yaw - 0.15) / 0.2));
        raw *= turn;                                            // 頭轉太側，不可信
        recent.push(raw); if (recent.length > 2) recent.shift();
        const score = recent.reduce((a, b) => a + b, 0) / recent.length;
        // 沒在挑眉、頭也正對時，慢慢更新基準（適應姿勢、光線變化）
        if (score < 0.25 && turn > 0.9) {
          base.l += (m.l - base.l) * 0.02; base.r += (m.r - base.r) * 0.02; base.bd += (m.bd - base.bd) * 0.02; base.ed += (m.ed - base.ed) * 0.02;
        }
        last = { score, info: { text: `幾何 ${geo.toFixed(2)} · 表情 ${blend.toFixed(2)} · 眼 ${(eSigned * Math.sign(gSigned || 1)).toFixed(2)}${wink ? ' · 眨單眼' : ''}${m.yaw > 0.15 ? ' · 頭太側' : ''}`, face: true, geo, blend, eye: eSigned * Math.sign(gSigned || 1), wink, yaw: m.yaw, side: gSigned > 0 ? '左' : '右' } };
        return last;
      },
      reset() { base = null; warm = []; recent = []; },
    };
  },
};
