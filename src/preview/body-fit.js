// 裝甲貼合身體的尺寸。只看肩寬的話，側身或離遠（肩膀偵測變窄）整套會縮小，所以改成用整個骨架一起量。
// 單位 U＝「模型的一公尺在畫面上有幾個像素」。常數是真人比例換算到模型身高：肩寬 .39、肩到胯 .54。
const SHOULDER = .39, TORSO = .54, FACE = .21;
const MODEL_TORSO = .56; // 模型肩線 y 1.48 → 胯 y .92
export const LOOK = .905; // 裝甲相對真人的厚度（沿用原本肩寬 116% 的觀感）
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// p＝{left,right,hipL,hipR}（x 向右、y 向上的像素）；dz＝左肩深度－右肩深度（像素，越大越遠）；face＝臉寬
export function measure({ left, right, hipL, hipR, dz = 0, face = 0 }) {
  const D = Math.hypot(left.x - right.x, left.y - right.y);
  // 深度有雜訊：小角度當正面
  const raw = Math.atan2(dz * .8, Math.max(D, 1));
  const yaw = clamp(raw * clamp((Math.abs(raw) - .1) / .25, 0, 1), -1.05, 1.05);
  const shoulder = D / Math.max(.5, Math.cos(yaw));
  const mid = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  const roll = Math.atan2(left.y - right.y, left.x - right.x);
  let torso = 0, lean = null;
  if (hipL && hipR) {
    const dx = mid.x - (hipL.x + hipR.x) / 2, dy = mid.y - (hipL.y + hipR.y) / 2;
    torso = Math.hypot(dx, dy);
    if (torso > shoulder * .5 && torso < Math.max(shoulder, face * 2) * 2.6 && dy > 0) lean = -Math.atan2(dx, dy);
    else torso = 0;
  }
  const U = Math.max(shoulder / SHOULDER, torso / TORSO, face / FACE);
  return {
    U, yaw, hips: torso > 0,
    tall: torso ? torso / MODEL_TORSO : U * LOOK, // 軀幹上下的縮放
    wide: clamp(shoulder / SHOULDER, U * .8, U) * LOOK,
    roll: lean === null ? roll : lean * .75 + clamp(roll, -.5, .5) * .25,
  };
}

// 大小慢慢跟（不抖、偵測突然變窄也不會一縮）；角度快一點
export function bodyFit() {
  let s = null;
  return {
    reset() { s = null; },
    get value() { return s; },
    update(input, dt) {
      const m = measure(input);
      if (!(m.U > 0 && m.wide > 0 && m.tall > 0)) return s || m; // 壞資料不要混進來
      if (!s) return (s = m);
      const slow = 1 - Math.exp(-dt / 140), quick = 1 - Math.exp(-dt / 70);
      for (const k of ['U', 'tall', 'wide']) s[k] *= (m[k] / s[k]) ** slow;
      for (const k of ['yaw', 'roll']) s[k] += (m[k] - s[k]) * quick;
      s.hips = m.hips;
      return s;
    },
  };
}
