// 效果：影分身（切換型 toggle）——結一次十字印，兩旁冒出分身，煙一條一條纏著分身繞；再結一次，分身冒煙收回
//
// 三個階段（引擎管，跟響指消失一樣）：
//   out  分身出現：每個分身的位置捲起 3～4 條連續的煙帶繞著身體轉（前半圈蓋在分身前面、後半圈在分身後面），
//        分身在煙裡浮現；煙帶尾巴捲起來，慢慢往外散、變細、淡掉
//   gone 分身一直在：用人像遮罩把「現在的你」複製到兩旁，每個分身慢一點點（0.1～0.3 秒）才跟上，看起來像各自在動
//   in   收回：煙帶再捲一次，分身在煙裡消失
// 煙帶刻意畫成「一整條」的帶子（沿螺旋線、寬度平滑變化、尾端捲成漩渦），不要一顆一顆的雲（0.11.0 使用者要求）。
// 分身只用畫面本身（人像遮罩切出來的你），不用背景圖：分身畫在原畫面上、你自己再蓋在最上面，所以不用先拍背景。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const RING = 10;            // 延遲用的畫面暫存張數
const SMOKE_MS = 1500;      // 一次煙從捲起到散完

export default {
  name: 'shadowClone',
  toggle: true,
  needs: 'segmentation',
  description: '影分身：結十字印，兩旁冒出跟著你動的分身，連續的煙帶纏繞著分身捲起來；再結一次印，分身冒煙消失',
  params: {
    count: '分身幾個：2 或 4，預設 2',
    spread: '分身離你多遠（人寬的幾倍），預設 0.9',
    lag: '每個分身慢多少跟上（毫秒），預設 100',
    outMs: '分身出現要多久，預設 700',
    inMs: '分身消失要多久，預設 700',
  },
  duration(o, phase) { return phase === 'in' ? (o.inMs ?? 700) + 800 : (o.outMs ?? 700); },

  draw(ctx, w, h, t, o, assets) {
    const { scene, phase } = assets;
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    if (!scene) return;
    if (S.w !== w || S.h !== h) setup(S, w, h);
    const hasMask = scene.hasMask ? scene.hasMask(now) : !!scene.core;

    // 每次換階段（出現、收回）就捲一次煙
    if (S.phase !== phase) {
      if (phase === 'out' || phase === 'in') { S.smokeT = now; S.seed = Math.random() * 100; }
      S.phase = phase;
    }

    // 人在哪（每 0.25 秒從遮罩算一次外框，平滑）
    if (hasMask && (!S.boxAt || now - S.boxAt > 250)) { S.boxAt = now; const b = bbox(scene, w, h); if (b) S.box = S.box ? lerpBox(S.box, b, 0.5) : b; }
    const box = S.box || { x0: w * 0.3, x1: w * 0.7, y0: h * 0.2, y1: h };

    // 1. 這一格的「你」（遮罩切出來）存進環形暫存
    S.k = (S.k + 1) % RING;
    const slot = S.ring[S.k];
    slot.t = now;
    const P = slot.ctx;
    P.globalCompositeOperation = 'copy';
    P.drawImage(ctx.canvas, 0, 0);
    if (hasMask) {
      P.globalCompositeOperation = 'destination-in';
      P.drawImage(scene.core || scene.mask, 0, 0, w, h);
    }
    P.globalCompositeOperation = 'source-over';

    // 2. 分身的出現程度
    const tIn = o.inMs ?? 700;
    let vis;
    if (phase === 'out') vis = smooth((t - 150) / 350);
    else if (phase === 'gone') vis = 1;
    else vis = 1 - smooth((t - 120) / Math.max(1, tIn * 0.45));

    const count = (o.count ?? 2) >= 4 ? 4 : 2;
    const pw = box.x1 - box.x0;
    const off = Math.max(w * 0.22, Math.min(w * 0.4, pw * (o.spread ?? 0.9)));
    const lag = o.lag ?? 100;
    const pcx = (box.x0 + box.x1) / 2;
    // 後排（4 個時）先畫：小一點、高一點、暗一點；前排再畫
    const clones = [];
    if (count === 4) for (const sgn of [-1, 1]) clones.push({ dx: sgn * off * 1.75, sc: 0.86, delay: lag * 3, dark: 0.82 });
    for (const sgn of [-1, 1]) clones.push({ dx: sgn * off, sc: 1, delay: lag * (sgn < 0 ? 1 : 2), dark: 0.94 });

    // 煙（每個分身一組），先畫後半圈、分身、再畫前半圈
    const smokeAge = S.smokeT != null ? now - S.smokeT : Infinity;
    const smokeOn = smokeAge < SMOKE_MS;
    if (smokeOn) { S.back.clearRect(0, 0, w, h); S.front.clearRect(0, 0, w, h); }

    for (const c of clones) {
      const cx = pcx + c.dx;
      if (smokeOn) smokeAround(S, cx, box, c.sc, smokeAge, w, h, S.seed + c.dx * 0.01);
    }
    const dt = Math.min(0.1, S.lastT != null ? (now - S.lastT) / 1000 : 1 / 30);
    S.lastT = now;
    if (smokeOn) drawDebris(S, dt, h, 1 - smooth((smokeAge - 700) / 600));
    if (smokeOn) soft(ctx, S.backC, h);

    if (vis > 0.01 && hasMask) {
      for (const c of clones) {
        const src = pick(S, now - c.delay);
        ctx.save();
        ctx.globalAlpha = vis;
        // 以腳底（畫面底）為基準縮放
        const cx = pcx + c.dx, by = Math.min(h, box.y1);
        ctx.translate(cx, by); ctx.scale(c.sc, c.sc); ctx.translate(-pcx, -by);
        if (c.dark < 1) ctx.filter = `brightness(${c.dark})`;
        ctx.drawImage(src, 0, 0);
        ctx.restore();
      }
      // 你自己蓋在最上面（分身靠近時會被你擋住）
      ctx.drawImage(slot.c, 0, 0);
    }
    if (smokeOn) soft(ctx, S.frontC, h);
  },
};

// 煙層：先畫一次模糊的當柔光（蓬鬆感），再畫清楚的
function soft(ctx, layer, h) {
  ctx.save();
  ctx.filter = `blur(${Math.max(2, Math.round(h * 0.008))}px)`;
  ctx.globalAlpha = 0.55;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  ctx.drawImage(layer, 0, 0);
}

function setup(S, w, h) {
  S.w = w; S.h = h; S.k = 0;
  S.ring = Array.from({ length: RING }, () => { const c = new OffscreenCanvas(w, h); return { c, ctx: c.getContext('2d'), t: -1e9 }; });
  S.backC = new OffscreenCanvas(w, h); S.back = S.backC.getContext('2d');
  S.frontC = new OffscreenCanvas(w, h); S.front = S.frontC.getContext('2d');
}

// 找最接近目標時間（但不晚於）的那一格；暫存不夠舊就用最舊的
function pick(S, want) {
  let best = null;
  for (const s of S.ring) if (s.t <= want && (!best || s.t > best.t)) best = s;
  if (!best) { for (const s of S.ring) if (s.t > -1e8 && (!best || s.t < best.t)) best = s; }
  return (best || S.ring[S.k]).c;
}

function bbox(scene, w, h) {
  const d = scene.raw, mw = scene.maskW, mh = scene.maskH;
  if (!d || !mw) return null;
  let x0 = mw, x1 = -1, y0 = mh, y1 = -1;
  for (let y = 0; y < mh; y += 2) for (let x = 0; x < mw; x += 2) {
    if (d[y * mw + x] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0) return null;
  return { x0: (x0 / mw) * w, x1: (x1 / mw) * w, y0: (y0 / mh) * h, y1: ((y1 + 2) / mh) * h };
}
const lerpBox = (a, b, k) => ({ x0: a.x0 + (b.x0 - a.x0) * k, x1: a.x1 + (b.x1 - a.x1) * k, y0: a.y0 + (b.y0 - a.y0) * k, y1: a.y1 + (b.y1 - a.y1) * k });

// ── 纏繞的煙帶（0.11.1 細緻版）─────────────────────────────
// 每條煙帶＝沿著繞身體的螺旋線（橢圓 + 斜著往上或往下）走 0.75～1 圈（繞太多圈會像彈簧），尾巴捲成粗的漩渦。
// 細節（照使用者給的參考圖）：
//   - 邊緣是一圈連在一起的「雲朵小弧」（扇貝狀，沿弧長排，大小一致），上緣大、下緣小 → 蓬鬆但還是一整條
//   - 寬度會像帶子扭轉一樣變窄再變寬；頭細、身體粗、漩渦保持粗，最後一小段才收細
//   - 三層上色：下緣灰色陰影 → 白色本體 → 偏上緣的亮面；邊緣灰黑細線（不描頭尾，前後段接得起來）
//   - 本體裡有幾條順著煙流動的灰色細線（會沿著煙慢慢流）
//   - 每條主煙帶在後半段分出 1 條細煙絲，自己捲一小圈
//   - 冒出來時噴出一些小碎石／灰塵往外飛、往下掉
// 深度：sin(角度) > 0 的那半圈在身體前面（front 層），另外半圈在 back 層（被分身擋住）。
// 動畫：age 0～260ms 煙頭沿著路徑捲出去；之後整條慢慢繞著轉、往外擴、變細、淡掉。
function smokeAround(S, cx, box, sc, age, w, h, seed) {
  const bw = (box.x1 - box.x0) * sc;
  const top = box.y1 - (box.y1 - box.y0) * sc;
  const bh = box.y1 - top;
  const rnd = mulberry(Math.floor(seed * 1000) + 7);
  const N = 3;
  const grow = smooth(age / 260);
  const fade = 1 - smooth((age - 500) / (SMOKE_MS - 500));
  const spin = age / 900;
  const expand = 1 + 0.35 * smooth(age / SMOKE_MS);
  for (let k = 0; k < N; k++) {
    const yc = top + bh * (0.25 + 0.5 * (k / (N - 1)) + (rnd() - 0.5) * 0.08);
    const dir = k % 2 ? 1 : -1;
    const rx = bw * (0.55 + rnd() * 0.15) * expand, ry = bh * (0.1 + rnd() * 0.06) * expand;
    const turns = 0.75 + rnd() * 0.3;
    const rise = bh * (0.25 + rnd() * 0.2) * (k % 2 ? 1 : -1) - bh * 0.06 * smooth(age / SMOKE_MS);
    const th0 = rnd() * Math.PI * 2 + dir * spin;
    const W = h * (0.03 + rnd() * 0.012) * (0.65 + 0.35 * fade) * Math.min(1.2, 0.7 + sc * 0.4);
    const pts = [];
    const M = 80;
    for (let i = 0; i <= M; i++) {
      const s = (i / M) * grow;
      const th = th0 + dir * s * turns * Math.PI * 2;
      pts.push([cx + Math.cos(th) * rx, yc + Math.sin(th) * ry + s * rise, Math.sin(th)]);
    }
    const bodyN = pts.length;
    if (grow > 0.98) curl(pts, dir, W * 2.2, 1.25); // 尾巴捲起來
    ribbon(S, pts, W, fade, k + seed, age, bodyN);
    // 細煙絲：從後半段分出來，往外岔開再自己捲一小圈
    const wispAt = smooth((age - 120) / 300);
    if (wispAt > 0.02) {
      const i0 = Math.floor(M * (0.45 + rnd() * 0.25) * grow);
      const a = pts[Math.max(0, i0 - 1)], b = pts[i0];
      let hd = Math.atan2(b[1] - a[1], b[0] - a[0]) - dir * (0.5 + rnd() * 0.3);
      const wp = [[b[0], b[1], b[2]]];
      const len = rx * (0.5 + rnd() * 0.3) * wispAt, steps = 18;
      let x = b[0], y = b[1];
      for (let j = 1; j <= steps; j++) { hd += dir * 0.05; x += Math.cos(hd) * len / steps; y += Math.sin(hd) * len / steps; wp.push([x, y, b[2]]); }
      if (wispAt > 0.9) curl(wp, -dir, W * 1.1, 1.0);
      ribbon(S, wp, W * 0.35, fade * 0.95, k * 3.7 + seed, age, wp.length);
    }
  }
  // 小碎石／灰塵（每次捲煙噴一次）
  if (!S.debris || S.debrisT !== S.smokeT) { S.debrisT = S.smokeT; S.debris = []; }
  if (age < 60 && !S.debris.some((d) => d.cx === cx)) {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.6;
      const sp = h * (0.25 + rnd() * 0.45);
      S.debris.push({ cx, x: cx + (rnd() - 0.5) * bw * 0.6, y: top + bh * (0.3 + rnd() * 0.5), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: h * (0.007 + rnd() * 0.008), rot: rnd() * 6, vr: (rnd() - 0.5) * 12, sides: 4 + Math.floor(rnd() * 3), tone: rnd() });
    }
  }
}

// 每格更新並畫碎石（畫在 front 層）
function drawDebris(S, dt, h, A) {
  const g = S.front;
  for (const d of S.debris || []) {
    d.vy += h * 1.4 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt;
    g.save();
    g.globalAlpha = A;
    g.translate(d.x, d.y); g.rotate(d.rot);
    g.beginPath();
    for (let i = 0; i < d.sides; i++) { const a = (i / d.sides) * Math.PI * 2, rr = d.r * (0.7 + 0.3 * Math.sin(i * 2.7 + d.tone * 9)); i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath();
    const c = Math.round(150 + d.tone * 60);
    g.fillStyle = `rgb(${c},${c - 12},${c - 30})`; g.fill();
    g.lineWidth = Math.max(1, d.r * 0.3); g.strokeStyle = 'rgba(60,55,50,0.9)'; g.stroke();
    g.restore();
  }
}

// 尾巴的漩渦：沿最後的方向一路越轉越緊
function curl(pts, dir, r0, turns) {
  const n = pts.length;
  const a = pts[n - 2], b = pts[n - 1];
  let hd = Math.atan2(b[1] - a[1], b[0] - a[0]);
  let x = b[0], y = b[1];
  const steps = 30, total = turns * Math.PI * 2;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const r = r0 * (1 - 0.7 * u);
    const dth = total / steps;
    hd += dir * dth;
    x += Math.cos(hd) * r * dth; y += Math.sin(hd) * r * dth;
    pts.push([x, y, b[2]]);
  }
}

// 中線 → 有寬度、有雲朵邊的帶子
function ribbon(S, pts, W, A, phase, age, bodyN) {
  const n = pts.length;
  if (n < 3 || A <= 0.01) return;
  // 弧長（雲朵小弧沿弧長排，大小才一致）
  const u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = u[n - 1] || 1;
  const lobeL = W * 3.2;          // 一個小弧多長
  const C = [], Nn = [], Wd = [], dep = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)];
    let tx = q[0] - p[0], ty = q[1] - p[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const s = u[i] / total;
    // 寬度：頭 12% 慢慢變粗；身體扭轉起伏；最後 7% 收細（漩渦保持粗）
    const head = Math.sin(Math.PI / 2 * Math.min(1, s / 0.12));
    const tail = Math.min(1, (1 - s) / 0.07);
    const twist = 0.62 + 0.38 * Math.abs(Math.cos(u[i] / (W * 9) + phase));
    const inCurl = i >= bodyN ? 0.85 : 1;
    Wd.push(W * Math.pow(head, 0.8) * Math.pow(Math.max(0, tail), 0.6) * twist * inCurl + 0.4);
    C.push([pts[i][0], pts[i][1]]); Nn.push([-ty, tx]); dep.push(pts[i][2] > 0);
  }
  // 兩條邊：上緣（法線朝上的那邊）小弧大、下緣小弧小；小弧＝|sin| 開根號（圓圓的、接縫是小尖角）
  const edge = (sign, amp, off) => C.map((c, i) => {
    const lobe = Math.pow(Math.abs(Math.sin((u[i] / lobeL) * Math.PI + off + phase)), 0.5);
    const r = Wd[i] * (1 + amp * lobe);
    return [c[0] + Nn[i][0] * r * sign, c[1] + Nn[i][1] * r * sign];
  });
  const up = Nn[Math.floor(n / 2)][1] < 0 ? 1 : -1; // 哪一邊是上緣
  const L = edge(1, up > 0 ? 0.42 : 0.16, 0), R = edge(-1, up > 0 ? 0.16 : 0.42, 1.3);
  const R0 = { C, Nn, Wd, u, L, R, up, W, A, flow: age / 1000 };
  let i = 0;
  while (i < n - 1) {
    const front = dep[i];
    let j = i;
    while (j < n - 1 && dep[j + 1] === front) j++;
    paint(front ? S.front : S.back, R0, Math.max(0, i - 1), Math.min(n - 1, j + 1));
    i = j + 1;
  }
}

function paint(g, R0, a, b) {
  const { C, Nn, Wd, u, L, R, up, W, A, flow } = R0;
  const path = (le, ri, dx = 0, dy = 0) => {
    g.beginPath();
    for (let k = a; k <= b; k++) k === a ? g.moveTo(le[k][0] + dx, le[k][1] + dy) : g.lineTo(le[k][0] + dx, le[k][1] + dy);
    for (let k = b; k >= a; k--) g.lineTo(ri[k][0] + dx, ri[k][1] + dy);
    g.closePath();
  };
  // 往中線縮的邊（k：0＝原邊、1＝中線）
  const toward = (E, k, bias) => E.map((p, i) => { const c = [C[i][0] + Nn[i][0] * Wd[i] * bias, C[i][1] + Nn[i][1] * Wd[i] * bias]; return [p[0] + (c[0] - p[0]) * k, p[1] + (c[1] - p[1]) * k]; });
  g.save();
  g.globalAlpha = A;
  g.lineJoin = 'round'; g.lineCap = 'round';
  // 1. 陰影：整條往下一點的灰
  path(L, R, 0, W * 0.3); g.fillStyle = '#c4cad2'; g.fill();
  // 2. 本體
  path(L, R); g.fillStyle = '#f5f6f8'; g.fill();
  // 3. 下緣那一半淡淡的灰（立體感）
  const lower = up > 0 ? R : L, upper = up > 0 ? L : R;
  path(toward(upper, 0.55, 0), lower); g.fillStyle = 'rgba(200,206,215,0.4)'; g.fill();
  // 4. 上緣亮面
  path(upper, toward(upper, 0.45, up > 0 ? 0.3 : -0.3)); g.fillStyle = '#ffffff'; g.fill();
  // 5. 流動的細線（沿中線上下各一條，斷斷續續、慢慢流）
  g.strokeStyle = 'rgba(140,148,160,0.6)'; g.lineWidth = Math.max(1, W * 0.06);
  for (const off of [0.25]) {
    let on = false;
    g.beginPath();
    for (let k = a; k <= b; k++) {
      const vis = Math.sin(u[k] / (W * 5.5) - flow * 4 + off * 10) > 0.45 && Wd[k] > W * 0.5;
      const x = C[k][0] + Nn[k][0] * Wd[k] * off, y = C[k][1] + Nn[k][1] * Wd[k] * off;
      if (vis) { on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; } else on = false;
    }
    g.stroke();
  }
  // 6. 外框細線（兩條邊分開描，不描頭尾）
  g.lineWidth = Math.max(1, W * 0.08); g.strokeStyle = 'rgba(120,128,140,0.85)';
  for (const E of [L, R]) { g.beginPath(); for (let k = a; k <= b; k++) k === a ? g.moveTo(E[k][0], E[k][1]) : g.lineTo(E[k][0], E[k][1]); g.stroke(); }
  g.restore();
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
