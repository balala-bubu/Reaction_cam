// 鋼鐵人的全身手勢（身體模型 33 點）。距離一律除以肩寬，y 往下為正。
// 起飛：兩手臂打直往下、手腕微微往外張（像腳底和手掌噴射）。胸口砲：兩手往兩側張開、挺胸（手腕在肩膀高度附近、在肩膀外側）。
const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));

export function suitPoses(frame, w, h) {
  const p = frame?.pose?.pts;
  const none = { flight: 0, chest: 0 };
  if (!p) return none;
  const at = (i) => (p[i * 4 + 3] > .5 ? { x: p[i * 4] * w, y: p[i * 4 + 1] * h } : null);
  const [ls, rs] = [at(11), at(12)];
  if (!ls || !rs) return none;
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (sw < 8) return none;
  const mid = (ls.x + rs.x) / 2;
  let flight = 1, chest = 1;
  for (const [s, e, r] of [[ls, at(13), at(15)], [rs, at(14), at(16)]]) {
    if (!e || !r) return none;
    const out = Math.sign(s.x - mid) || 1; // 往身體外側
    const drop = (r.y - s.y) / sw, wide = (r.x - s.x) * out / sw, elbowWide = (e.x - s.x) * out / sw;
    const u = { x: s.x - e.x, y: s.y - e.y }, v = { x: r.x - e.x, y: r.y - e.y };
    const straight = -(u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1); // 1＝打直
    flight = Math.min(flight, ramp(drop, .95, 1.25) * ramp(straight, .8, .93) * ramp(wide, -.05, .12) * (1 - ramp(wide, .75, 1)));
    chest = Math.min(chest, ramp(wide, .3, .55) * ramp(elbowWide, .1, .25) * (1 - ramp(drop, .75, .95)) * (1 - ramp(-drop, .5, .8)));
  }
  return { flight, chest };
}

// 維持 holdMs 才算一次；要放開（分數低）一下才能再算下一次
export function holdGesture(holdMs, releaseMs = 300) {
  let since = null, lowSince = null, spent = false;
  return (score, now) => {
    if (score >= .75) { lowSince = null; since ??= now; if (!spent && now - since >= holdMs) { spent = true; return true; } }
    else { since = null; if (score < .35) { lowSince ??= now; if (now - lowSince >= releaseMs) spent = false; } }
    return false;
  };
}
