// 拍手兩下。距離一律除以肩寬。真人拍手時兩手會互相擋住，所以短暫看不到（NaN）不重來，第二下也不用張很開。
const BLIND = 450;
export function doubleClap() {
  let armedAt = -Infinity, first = -Infinity, seen = -Infinity, lock = -Infinity;
  let touching = false, low = Infinity, reopened = false;
  function detect(distance, now) {
    if (now - seen > BLIND) { armedAt = first = -Infinity; touching = reopened = false; }
    detect.count = 0;
    if (!Number.isFinite(distance)) return false;
    seen = now;
    if (now < lock) return false;
    if (now - first > 1000) first = -Infinity;
    if (distance > .65) armedAt = now; // 第一下要從張開的狀態開始，雙手交握不算
    if (touching) {
      low = Math.min(low, distance);
      if (distance > low + .17) { touching = false; reopened = true; }
    } else if (distance < .46 && (reopened && first > -Infinity || now - armedAt < 900)) {
      touching = true; low = distance;
      const gap = now - first;
      if (reopened && gap >= 130 && gap <= 1000) {
        lock = now + 2600; first = armedAt = -Infinity; touching = reopened = false;
        return true;
      }
      first = now; reopened = false;
    }
    detect.count = first > -Infinity ? 1 : 0;
    return false;
  }
  detect.count = 0; // 已經拍到幾下（給畫面提示用）
  return detect;
}

// 兩手距離÷肩寬：手部模型看到兩隻手就用它（比較準），不然用身體的手腕；
// 兩手剛靠近就剩一隻＝疊在一起，當作碰到。
export function clapDistance() {
  let near = -Infinity;
  return (frame, w, h, now) => {
    const p = frame.pose?.pts, f = frame.face?.pts;
    const gap = (d, n, i, j) => Math.hypot((d[i * n] - d[j * n]) * w, (d[i * n + 1] - d[j * n + 1]) * h);
    const shoulders = p && p[11 * 4 + 3] > .4 && p[12 * 4 + 3] > .4 ? gap(p, 4, 11, 12) : 0;
    const width = Math.max(shoulders, f ? gap(f, 3, 234, 454) * 2 : 0);
    if (!(width > 8)) return NaN;
    const hands = (frame.hands || []).filter((x) => x.pts?.length >= 63);
    if (hands.length >= 2) {
      const mid = (x) => [(x.pts[0] + x.pts[27]) / 2 * w, (x.pts[1] + x.pts[28]) / 2 * h];
      const [a, b] = hands.map(mid), d = Math.hypot(a[0] - b[0], a[1] - b[1]) / width;
      if (d < .95) near = now;
      return d;
    }
    const wrists = p && p[15 * 4 + 3] > .3 && p[16 * 4 + 3] > .3 ? gap(p, 4, 15, 16) / width : NaN;
    if (hands.length === 1 && now - near < 350 && !(wrists > .8)) return .25;
    return wrists;
  };
}
