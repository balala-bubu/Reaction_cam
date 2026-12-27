// 裝甲的關節追蹤：偵測一秒只有十幾次、而且晚 0.1 秒才到，直接拿來畫會一頓一頓又慢半拍。
// 每個關節各自：濾雜訊（慢的時候重、快的時候輕）→ 照速度往前補偵測延遲 → 每格平滑。
// 漏抓時先留在原位 HOLD 毫秒，換成猜的位置時慢慢滑過去，不會跳。
const HOLD = 450, LEAD = 140, REACH = .1; // REACH：最多往前補多少（模型的公尺）
const smooth01 = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

export function jointTrack() {
  let joints = new Map(), blends = new Map();
  return {
    reset() { joints = new Map(); blends = new Map(); },
    // 還跟得到的關節，可見度門檻放低一點，才不會在門檻附近一直閃
    alive(key, now) { const j = joints.get(key); return !!j && now - j.t < HOLD; },
    // t＝那張畫面拍下的時間；unit＝模型一公尺是幾個像素
    observe(key, x, y, t, unit) {
      if (!Number.isFinite(x + y + t) || !(unit > 0)) return;
      const j = joints.get(key), dt = j ? t - j.t : Infinity;
      if (dt <= 0) return;
      if (dt >= HOLD) { joints.set(key, { t, x, y, vx: 0, vy: 0, odd: 0, ox: j?.ox ?? x, oy: j?.oy ?? y, fresh: !j }); return; }
      const vx = (x - j.x) / dt, vy = (y - j.y) / dt;
      // 一格之內跳超過 0.7 公尺：多半是認錯，連續兩次都在那邊才相信
      if (Math.hypot(x - j.x, y - j.y) > unit * .7 && dt < 200 && !j.odd) { j.odd = 1; return; }
      j.odd = 0;
      j.vx += (vx - j.vx) * .85; j.vy += (vy - j.vy) * .85;
      const speed = Math.hypot(j.vx, j.vy) / unit * 1000; // 公尺／秒
      const k = 1 / (1 + 1000 / (2 * Math.PI * (1.6 + 14 * speed)) / dt);
      j.x += (x - j.x) * k; j.y += (y - j.y) * k; j.t = t;
    },
    read(key, now, dt, unit) {
      const j = joints.get(key);
      if (!j || now - j.t >= HOLD) return null;
      const speed = Math.hypot(j.vx, j.vy) / unit * 1000, age = now - j.t;
      // 停著不動時不預測（不抖）；太久沒新資料就慢慢收回，不要一直往外飄
      let lead = Math.min(age, LEAD) * smooth01((speed - .12) / .5) * (1 - smooth01((age - 220) / 200));
      lead = Math.min(lead, unit * REACH / (Math.hypot(j.vx, j.vy) || 1e-9));
      const x = j.x + j.vx * lead, y = j.y + j.vy * lead;
      if (j.fresh) { j.ox = x; j.oy = y; j.fresh = false; }
      // 先照速度走一步，再修正誤差：平滑但不會因此又慢半拍
      const step = age < 260 ? dt * smooth01((speed - .12) / .5) : 0;
      j.ox += j.vx * step; j.oy += j.vy * step;
      const k = 1 - Math.exp(-dt / (55 - 25 * smooth01(speed / .8)));
      j.ox += (x - j.ox) * k; j.oy += (y - j.oy) * k;
      return { x: j.ox, y: j.oy };
    },
    // 同一個位置的來源換了（看到的 ↔ 猜的）：從原本的地方滑過去。會直接改 p 的 x、y
    blend(key, p, source, now) {
      const b = blends.get(key);
      if (!b || now - b.now > 300) { blends.set(key, { source, now, x: p.x, y: p.y, at: now, dx: 0, dy: 0 }); return p; }
      if (b.source !== source) Object.assign(b, { source, at: now, dx: b.x - p.x, dy: b.y - p.y });
      const k = Math.exp(-(now - b.at) / 90);
      p.x += b.dx * k; p.y += b.dy * k;
      b.x = p.x; b.y = p.y; b.now = now;
      return p;
    },
  };
}
