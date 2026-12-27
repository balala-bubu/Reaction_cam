// 卸裝／關掉特效：每塊裝甲從現在的位置噴射飛出畫面。
// 開始那一刻就把位置記下來，之後只看時間，不靠偵測；時間到一定結束，不會卡在畫面上。
import * as T from 'three';
import { plume } from './flight.js';

export const EXIT_MS = 1150;
const STAGGER = 200, RUN = EXIT_MS - STAGGER;

// 第 age 毫秒飛了多遠（0～1）：先彈開一點，再加速衝出去
export function exitTravel(age, delay = 0) {
  const t = Math.max(0, Math.min(1, (age - delay) / RUN));
  return .035 * Math.sin(Math.min(1, t / .25) * Math.PI / 2) + .965 * t ** 2.3;
}

// parts＝[{center:{x,y}, size}]（y 向上的像素）→ 補上方向、距離、延遲、轉動；保證飛到底時整塊在畫面外
export function planExit(parts, w, h) {
  if (!parts.length) return parts;
  const cx = parts.reduce((a, p) => a + p.center.x, 0) / parts.length;
  const ys = parts.map((p) => p.center.y), top = Math.max(...ys), tall = Math.max(1, top - Math.min(...ys));
  const spread = Math.max(1, ...parts.map((p) => Math.abs(p.center.x - cx)));
  for (const p of parts) {
    const side = (p.center.x - cx) / spread, high = (p.center.y - Math.min(...ys)) / tall;
    // 手腳往兩旁、頭胸往上，全部都帶一點往上（往前噴射離開的感覺）
    const dir = { x: Math.abs(side) < .12 ? side : Math.sign(side) * (.45 + Math.abs(side)), y: .3 + .9 * high };
    const len = Math.hypot(dir.x, dir.y); dir.x /= len; dir.y /= len;
    const pad = p.size, reach = [];
    if (dir.x > .01) reach.push((w + pad - p.center.x) / dir.x);
    if (dir.x < -.01) reach.push((p.center.x + pad) / -dir.x);
    reach.push((h + pad - p.center.y) / dir.y);
    Object.assign(p, { dir, far: Math.max(1, Math.min(...reach)), delay: STAGGER * (1 - Math.min(1, Math.abs(side) * .6 + high * .4)), spin: -(Math.sign(side) || 1) * (.5 + .5 * Math.abs(side)) });
  }
  return parts;
}

// 這一塊在 age 毫秒時要多乘的矩陣
export function exitMatrix(p, age) {
  const d = p.far * exitTravel(age, p.delay), t = Math.max(0, Math.min(1, (age - p.delay) / RUN));
  const { x, y } = p.center;
  return new T.Matrix4().makeTranslation(x + p.dir.x * d, y + p.dir.y * d, 0)
    .multiply(new T.Matrix4().makeRotationZ(p.spin * t * t))
    .multiply(new T.Matrix4().makeTranslation(-x, -y, 0));
}

export function drawExitJet(ctx, p, age, h, now) {
  const t = (age - p.delay) / RUN;
  if (!p.jet || t <= 0 || t >= 1) return;
  const d = p.far * exitTravel(age, p.delay) - p.size * p.jet; // 從這一塊的後緣噴出來，不要蓋住裝甲
  // 噴射口朝飛行的反方向（畫布 y 向下）
  plume(ctx, p.center.x + p.dir.x * d, h - (p.center.y + p.dir.y * d), Math.atan2(p.dir.y, -p.dir.x),
    p.size * .5 * Math.min(1, t / .12), now);
}
