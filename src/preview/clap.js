// 拍手兩下。距離一律除以肩寬。
// 0.21.0：要「看到兩手從張開合起來」而且「同時聽到啪一聲」才算一下（只有其中一個都不算）。
// 麥克風不能用、或正在播我們自己的音效時，改用比較嚴格的純畫面判斷。
const KEEP = 1700, LOCK = 2600;
const GAP_MIN = 180, GAP_MAX = 1000;
const LOUD = { touch: .45, open: .65, rebound: .1, within: 900 };  // 有聲音佐證
const MUTE = { touch: .36, open: .75, rebound: .2, within: 600 };  // 只看畫面

// detect(距離, 現在, 聽到的啪聲時間陣列；null＝現在聽不到聲音) → 拍完第二下時回傳 true
export function doubleClap() {
  let track = [], first = null, lock = -Infinity, used = -Infinity, touching = false;
  // [from,to] 之間有沒有合掌，而且合掌之前是從張開的狀態靠過來的
  function contact(from, to, rule) {
    let hit = null;
    for (const s of track) if (s.t >= from && s.t <= to && (!first || s.t > first.seen) && s.d < rule.touch && (!hit || s.d < hit.d)) hit = s;
    if (!hit) return null;
    let wide = 0;
    for (const s of track) if (s.t < hit.t && s.t >= hit.t - rule.within && (!first || s.t > first.seen)) wide = Math.max(wide, s.d);
    return wide >= (first ? hit.d + rule.rebound : rule.open) ? hit : null;
  }
  function add(at, seen) {
    const gap = first ? at - first.at : Infinity;
    if (gap >= GAP_MIN && gap <= GAP_MAX) { first = null; track = []; lock = seen + LOCK; touching = false; return true; }
    first = { at, seen };
    return false;
  }
  function detect(distance, now, sounds = null) {
    detect.count = 0; detect.silent = false;
    if (now < lock) { used = now; return false; }
    if (first && now - first.at > GAP_MAX + 450) first = null;
    while (track.length && now - track[0].t > KEEP) track.shift();
    if (Number.isFinite(distance)) track.push({ t: now, d: distance });
    let done = false;
    if (sounds) {
      touching = false;
      for (const at of sounds) {
        if (at <= used || now - at > 450) continue;
        // 偵測比聲音晚一點到，所以聽到之後再等 0.42 秒看有沒有合掌
        const hit = contact(at - 180, at + 420, LOUD);
        if (!hit) continue;
        used = at;
        if ((done = add(at, hit.t))) break;
      }
      detect.silent = !done && !first && !!contact(now - 700, now - 350, LOUD);
    } else if (Number.isFinite(distance)) {
      if (distance >= MUTE.touch + .08) touching = false;
      else if (distance < MUTE.touch && !touching && contact(now, now, MUTE)) { touching = true; done = add(now, now); }
    }
    detect.count = first ? 1 : 0;
    return done;
  }
  detect.count = 0;      // 已經拍到幾下（給畫面提示用）
  detect.silent = false; // 看到合掌但沒聽到聲音
  return detect;
}

// 兩手距離÷肩寬：手部模型看到兩隻手就用它（比較準），不然用身體的手腕；
// 兩手剛靠近就剩一隻、而且剩的那隻在剛才兩手的正中間＝疊在一起，當作碰到。
// （只是另一隻手離開畫面或漏抓時，剩的那隻會在原來的位置，不能算。）
export function clapDistance() {
  let near = null;
  return (frame, w, h, now) => {
    const p = frame.pose?.pts, f = frame.face?.pts;
    const gap = (d, n, i, j) => Math.hypot((d[i * n] - d[j * n]) * w, (d[i * n + 1] - d[j * n + 1]) * h);
    const shoulders = p && p[11 * 4 + 3] > .4 && p[12 * 4 + 3] > .4 ? gap(p, 4, 11, 12) : 0;
    const width = Math.max(shoulders, f ? gap(f, 3, 234, 454) * 2 : 0);
    if (!(width > 8)) return NaN;
    const mid = (x) => [(x.pts[0] + x.pts[27]) / 2 * w, (x.pts[1] + x.pts[28]) / 2 * h];
    const hands = (frame.hands || []).filter((x) => x.pts?.length >= 63);
    if (hands.length >= 2) {
      const [a, b] = hands.map(mid), d = Math.hypot(a[0] - b[0], a[1] - b[1]) / width;
      near = d < 1 ? { now, d, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 } : null;
      return d;
    }
    const wrists = p && p[15 * 4 + 3] > .45 && p[16 * 4 + 3] > .45 ? gap(p, 4, 15, 16) / width : NaN;
    if (hands.length === 1 && near && now - near.now < 350 && !(wrists > .8)) {
      const [x, y] = mid(hands[0]);
      if (Math.hypot(x - near.x, y - near.y) / width < Math.max(.1, near.d * .3)) return .25;
    }
    return wrists;
  };
}
