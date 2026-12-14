// 共用的 21 點時序濾波。保留三維關節位置，外推只作用在掌心平移。
function motionWeight(speed) {
  const t = Math.max(0, Math.min(1, (speed - 0.085) / 0.415));
  return t * t * (3 - 2 * t);
}

// 使用掌根與四個指根的共同位移，避免單一指節的深度雜訊放大成旋轉。
const ANCHORS = [0, 5, 9, 13, 17];
function center(pts) {
  return [0, 1].map((axis) => ANCHORS.reduce((sum, i) => sum + pts[3 * i + axis], 0) / ANCHORS.length);
}

export function track(S, pts, now, sampleAt = now) {
  const tr = S.tr;
  if (tr && sampleAt <= tr.sampleAt) return; // 隔次推論可能沿用同一份手部資料
  if (pts.length !== 63 || !pts.every(Number.isFinite)) return;
  const c = center(pts);
  if (!tr || sampleAt - tr.sampleAt > 180) {
    S.tr = { tgt: Float32Array.from(pts), c, vel: [0, 0], seen: now, sampleAt, spd: 0 };
    return;
  }
  const gap = Math.max(0.01, (sampleAt - tr.sampleAt) / 1000);
  const velocity = c.map((x, i) => (x - tr.c[i]) / gap);
  const speed = Math.hypot(...velocity);
  // 單幀突然跳到遠處時，等下一次觀測確認。連續移動則照常跟隨。
  if (speed > 4 && speed * gap > 0.16 && !tr.pending) {
    tr.pending = true;
    return;
  }
  tr.pending = false;
  const blend = 1 - Math.exp(-gap / 0.035);
  tr.vel = velocity.map((v, i) => tr.vel[i] + (v - tr.vel[i]) * blend);
  // 同方向連續移動才增加跟手速度，方向反覆的小抖動互相抵消。
  tr.spd = Math.min(speed, Math.hypot(...tr.vel));
  const motion = motionWeight(tr.spd);
  for (let i = 0; i < 63; i++) {
    const depth = i % 3 === 2;
    const tau = depth ? 0.085 - 0.05 * motion : 0.066 - 0.060 * motion;
    tr.tgt[i] += (pts[i] - tr.tgt[i]) * (1 - Math.exp(-gap / tau));
  }
  tr.c = c;
  tr.seen = now;
  tr.sampleAt = sampleAt;
}


// 同一觀測只濾波一次。快照不與下一幀更新中的緩衝區共用記憶體。
const samples = new WeakMap();
export function prepareHand(state, hand, now) {
  track(state, hand.pts, now, hand.sampleAt);
  const tr = state.tr;
  if (!tr) return null;
  const result = { ...tr, tgt: tr.tgt.slice(), vel: tr.vel.slice() };
  samples.set(hand, result);
  return result;
}

export function followHand(state, hand, now) {
  const sample = samples.get(hand);
  if (sample) state.tr = sample;
  else track(state, hand.pts, now, hand.sampleAt);
}
