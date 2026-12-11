// 觸發器：蜘蛛人射絲——食指＋小指伸直、中指＋無名指彎向掌心（拇指伸不伸都可以），比著手勢「揮一下」＝射一發。
// 配合持續型效果 spiderWeb（continuous）：
//   - 只比手勢、沒揮：分數＝手勢 × 0.45（低於門檻，不會觸發；但高於門檻一半，射過之後維持「蜘蛛模式」可以連發）
//   - 揮一下（手勢在 0.5 秒內看過，手掌中心 0.35 秒內移動超過 1.3 個手掌長）：分數＝1，latch 300ms，info.shot＝這一發
// 揮太快時手部模型可能抓不到手：手不見之前那段移動夠快也算一發（方向用消失前的移動）。
// 往正前方（朝鏡頭推，0.9.4）：畫面上位置幾乎不動、手變大 → 0.35 秒內手掌長變大 push 倍以上＝一發，shot.forward＝true（dx＝dy＝0）。
// 座標慣例跟其他觸發器一樣：x 乘過 aspect、單位是畫面高度（像素＝值 × 畫面高）。
import { ramp, dist, pt } from '../lib/math.js';

const WIN = 350;       // 看最近多久的移動（毫秒）
const POSE_MEMO = 500; // 手勢在這段時間內看過就算（揮的時候會糊）

export function spiderPose(h, a = 1) {
  const P = (i) => pt(h.pts, i, a);
  const w = P(0);
  const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1);
  const index = ramp(reach(8, 6), 1.05, 1.25);
  const pinky = ramp(reach(20, 18), 1.05, 1.25);
  const curled = Math.min(ramp(reach(12, 10), 1.15, 0.95), ramp(reach(16, 14), 1.15, 0.95));
  // 跟手槍手勢分開（0.9.6）：手部模型常把手槍手勢彎著的小指算成半伸直（實測蜘蛛分數 0.66），
  // 再看一次小指尖離掌心的距離：要有食指的 0.68 倍以上（手槍實測 0.41～0.51）
  const c = [0, 5, 9, 13, 17].reduce((s, i) => { const q = P(i); return [s[0] + q[0] / 5, s[1] + q[1] / 5]; }, [0, 0]);
  const pinkyOut = ramp(dist(P(20), c) / (dist(P(8), c) || 1), 0.56, 0.68);
  return Math.min(index, pinky, curled, pinkyOut);
}

const palm = (h, a) => {
  let x = 0, y = 0;
  for (const i of [0, 5, 9, 13, 17]) { const p = pt(h.pts, i, a); x += p[0]; y += p[1]; }
  return [x / 5, y / 5];
};

export default {
  name: 'spiderWeb',
  needs: 'hands',
  event: true, // 揮的那一下才成立，不套維持時間
  description: '蜘蛛人手勢（食指＋小指伸直、中間兩指彎）揮一下＝往揮的方向射出蜘蛛絲（info.shot）',
  params: {
    swing: '揮多遠才算（幾個手掌長，0.35 秒內），預設 1.3',
    gap: '兩發之間至少隔多久（毫秒），預設 350',
    push: '往鏡頭推：手掌變大幾倍才算（0.35 秒內），預設 1.35',
  },
  create(params = {}) {
    const swing = params.swing ?? 1.3, gap = params.gap ?? 350, push = params.push ?? 1.35;
    let hist = [], lastPts = null, poseAt = -1e9, pose = 0, size = 0.1;
    let lastShotAt = -1e9, shotId = 0, shot = null, missing = 0;
    const reset = () => { hist = []; lastPts = null; poseAt = -1e9; pose = 0; shot = null; lastShotAt = -1e9; missing = 0; };

    const tryShot = (now) => {
      if (now - lastShotAt < gap || now - poseAt > POSE_MEMO || hist.length < 2) return false;
      const end = hist[hist.length - 1];
      // 往回找 WIN 內最遠的起點
      let best = null, bd = 0;
      for (const s of hist) {
        if (end.t - s.t > WIN) continue;
        const d = Math.hypot(end.x - s.x, end.y - s.y);
        if (d > bd) { bd = d; best = s; }
      }
      if (best && bd >= swing * size) {
        const dx = (end.x - best.x) / bd, dy = (end.y - best.y) / bd;
        shot = { id: ++shotId, x: end.x, y: end.y, dx, dy, size, t: now };
      } else {
        // 往鏡頭推：手在 WIN 內變大夠多（用沒平滑的手掌長）
        let minSz = Infinity;
        for (const s of hist) if (end.t - s.t <= WIN && s.sz > 0) minSz = Math.min(minSz, s.sz);
        if (!(end.sz > 0 && minSz < Infinity && end.sz / minSz >= push)) return false;
        shot = { id: ++shotId, x: end.x, y: end.y, dx: 0, dy: 0, forward: true, size: end.sz, t: now };
      }
      lastShotAt = now;
      hist = [end];
      return true;
    };

    return {
      reset,
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1;
        const hands = frame.hands || [];
        // 選手：先選手勢最像的；手勢糊掉時選離上一個位置最近的那隻
        let pick = null, ps = 0;
        for (const h of hands) { const s = spiderPose(h, a); if (s > ps) { ps = s; pick = h; } }
        if (ps < 0.5 && hist.length) {
          const last = hist[hist.length - 1];
          let bd = Infinity;
          for (const h of hands) { const c = palm(h, a); const d = Math.hypot(c[0] - last.x, c[1] - last.y); if (d < bd) { bd = d; pick = h; } }
          if (bd > 0.6) pick = null; // 太遠＝另一隻手
        }
        pose = pick ? spiderPose(pick, a) : 0;
        if (pose >= 0.6) poseAt = now;
        if (pick) {
          missing = 0;
          if (pick.pts !== lastPts) { // 手部模型隔一次才跑，沒更新的那次不要當成「停住」
            lastPts = pick.pts;
            const c = palm(pick, a);
            const sz = dist(pt(pick.pts, 0, a), pt(pick.pts, 9, a));
            if (pose >= 0.6 && sz > 0) size += (sz - size) * 0.5; // 手掌長只在手勢清楚時更新（揮的時候會糊）
            hist.push({ x: c[0], y: c[1], sz, t: now });
            hist = hist.filter((s) => now - s.t <= WIN + 200);
            tryShot(now);
          }
        } else {
          missing++;
          if (missing === 1) tryShot(now); // 手剛不見：消失前那段夠快也算
          if (missing > 3) hist = [];
        }
        const fresh = shot && now - shot.t < 300;
        const score = fresh ? 1 : pose * 0.45;
        const c = pick ? palm(pick, a) : null;
        return {
          score,
          info: {
            text: `🕸 手勢 ${pose.toFixed(2)}${fresh ? ' · 射！' : ''}${hands.length ? '' : '（沒看到手）'}`,
            ball: c ? { x: c[0], y: c[1], r: size * 0.5 } : (shot ? { x: shot.x, y: shot.y, r: size * 0.5 } : null),
            shot,
          },
        };
      },
    };
  },
};
