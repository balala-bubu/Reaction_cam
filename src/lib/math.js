// 小工具：把一個量換算成 0~1 的分數
// ramp(v, 0.1, 0.3)：v ≤ 0.1 → 0，v ≥ 0.3 → 1，中間線性。fail > pass 時反過來（越小越好）。
export function ramp(v, fail, pass) {
  const t = (v - fail) / (pass - fail);
  return Math.max(0, Math.min(1, t));
}
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// 從 Float32Array(x,y,z…) 取第 i 個點，x 乘上畫面長寬比，讓距離在兩個方向一樣
export const pt = (pts, i, aspect = 1) => [pts[i * 3] * aspect, pts[i * 3 + 1]];
