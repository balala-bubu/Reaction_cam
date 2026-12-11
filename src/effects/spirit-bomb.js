// 效果：元氣彈（持續型 continuous）。觸發器見 detectors/spirit-bomb.js
// 畫法跟龜派氣功、死亡球 0.13.1 同一路線：全部是「光」（lighter 疊加的放射漸層、粗淡＋細亮多層線），沒有描邊、沒有平塗。
//   球＝白熱核心 → 淡青 → 天藍 → 深藍光霧，裡面有流動的光團、邊緣一圈輪廓光。
//   集氣：四面八方（大多從畫面下方）飛來發亮的晶點，彎彎地被吸進球裡；集中線指向球；球越大，晶點和集中線越多、越密，
//         而且越靠近球越亮越密（集中在球附近）。
//   融進畫面：整個畫面變暗偏藍，再用球當光源從上面照亮人和背景，球越大照越遠；震動漸強。
// 階段（引擎）：charge 兩手上方的球越集越大
//             fire   往揮的方向丟（往下揮＝砸向螢幕：球衝過來變超大、白光吞掉畫面再爆炸；往旁邊＝飛到那邊邊緣爆炸）
//             cancel 球縮小、晶點往外散掉

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

export default {
  name: 'spiritBomb',
  continuous: true,
  blocksOthers: true, // 集氣、飛行中不觸發別的（舉高的雙手會被當成 Absolute Cinema／比 O）
  description: '元氣彈：雙手高舉過頭，頭上集出越來越大的藍白色發光能量球；四面八方（尤其從下面）飛來發亮的晶點被吸進球裡、集中線指向球，球越大越多；兩手往下揮＝砸向螢幕、往旁邊揮＝往那邊丟出去爆炸；手放下沒揮→縮小散掉',
  params: {
    chargeMs: '集氣多久長到最大，預設 8000',
    maxR: '最大的球半徑（畫面高的幾倍），預設 0.85（直徑比畫面還高）',
    flyMs: '飛出去要多久（最大的球），預設 700；小球比較快',
    boomMs: '爆炸多久，預設 2200',
    cancelMs: '取消時散掉要多久，預設 600',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    if (phase === 'cancel') return o.cancelMs ?? 600;
    const p = power(o, o.chargedMs ?? 0);
    return Math.round((o.flyMs ?? 700) * (0.55 + 0.45 * p) + (o.boomMs ?? 2200) * (0.6 + 0.4 * p));
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    const phase = assets.phase || 'charge';
    const minR = h * 0.03, maxR = h * (o.maxR ?? 0.85);
    const radius = (p) => minR + (maxR - minR) * Math.pow(p, 0.8);

    // 兩手上方的位置：平滑跟著手
    const ball = assets.live?.ball;
    if (ball && (phase === 'charge' || S.tx == null)) {
      const gx = ball.x * h, gy = ball.y * h;
      if (S.tx == null) { S.tx = gx; S.ty = gy; }
      const k = 1 - Math.exp(-dt * 10);
      S.tx += (gx - S.tx) * k; S.ty += (gy - S.ty) * k;
    }
    if (S.tx == null) { S.tx = w / 2; S.ty = h * 0.15; }

    if (phase === 'charge') {
      const p = power(o, t);
      S.p = p;
      const r = radius(p);
      // 0.14.2（使用者）：球的下緣一直貼在手上方，越集越大是「往上長」、超出畫面上緣，不會往下蓋住人。
      //   手常常在畫面最上緣 → 下緣至少到 0.12h～0.4h（越大露越多，最多到畫面上半部），不然大球幾乎整顆在畫面外。
      S.x = S.tx; S.y = Math.max(S.ty - r * 0.95, h * (0.12 + 0.28 * Math.pow(p, 0.8)) - r);
      S.r = r;
      shake(ctx, w, h, S, h * (0.0015 + 0.009 * p * p));
      const pulse = 0.92 + 0.08 * Math.sin(now * 0.012) + 0.04 * (Math.random() - 0.5);
      ambient(ctx, w, h, S.x, S.y, r, (0.35 + 0.65 * smooth(p, 0, 0.6)) * pulse, smooth(p, 0, 0.6));
      focusLines(ctx, w, h, S, r, smooth(p, 0.02, 0.7), Math.round(10 + 60 * p), now);
      crystals(ctx, w, h, S, dt, p, r);
      drawBall(ctx, S, S.x, S.y, r, 0.8 + 0.2 * p, now, p);
      return;
    }

    if (phase === 'cancel') {
      const q = clamp01(t / (o.cancelMs ?? 600));
      const r = (S.r ?? minR) * (1 - smooth(q, 0, 1));
      ambient(ctx, w, h, S.x, S.y, S.r ?? minR, (1 - q) * 0.6, smooth(S.p ?? 0, 0, 0.6) * (1 - q));
      for (const c of S.cry || []) c.out = true;
      crystals(ctx, w, h, S, dt, 0, r, 1 - q);
      if (r > 1) drawBall(ctx, S, S.x, S.y, r, 1 - q, now, (S.p ?? 0) * (1 - q));
      return;
    }

    // ---- fire ----
    const cm = S.chargedMs ?? (S.p ?? 0) * (o.chargeMs ?? 8000);
    const p = power(o, cm);
    const r0 = S.r ?? radius(p);
    const aim = S.aim || { dx: 0, dy: 1, k: 0 };
    const toCam = aim.k < 0.5;
    const fly = (o.flyMs ?? 700) * (0.55 + 0.45 * p);
    if (S.x0 == null) {
      S.x0 = S.x ?? S.tx; S.y0 = S.y ?? S.ty;
      if (toCam) { S.ex = w / 2; S.ey = h * 0.55; }
      else {
        const { dx, dy } = aim;
        const tx = dx > 0.01 ? (w * 0.85 - S.x0) / dx : dx < -0.01 ? (w * 0.15 - S.x0) / dx : Infinity;
        const ty = dy > 0.01 ? (h * 0.8 - S.y0) / dy : dy < -0.01 ? (h * 0.2 - S.y0) / dy : Infinity;
        const d = Math.max(h * 0.3, Math.min(tx, ty));
        S.ex = S.x0 + dx * d; S.ey = S.y0 + dy * d;
      }
      S.trail = [];
      for (const c of S.cry || []) c.out = true;
    }
    const big = 0.3 + 0.7 * p;
    if (t < fly) {
      const k = clamp01(t / fly);
      const e = toCam ? k * k : 1 - Math.pow(1 - k, 2);
      const x = S.x0 + (S.ex - S.x0) * e, y = S.y0 + (S.ey - S.y0) * e;
      const r = toCam ? r0 + (Math.hypot(w, h) * 0.75 - r0) * k * k * k : r0;
      ambient(ctx, w, h, x, y, r, 1.1, smooth(p, 0, 0.6));
      shake(ctx, w, h, S, h * 0.014 * big);
      S.x = x; S.y = y;
      crystals(ctx, w, h, S, dt, 0, r, 1 - k);
      S.trail.push({ x, y, r, t: now });
      S.trail = S.trail.filter((q) => now - q.t < 280);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < S.trail.length; i++) {
        const a = S.trail[i - 1], b = S.trail[i], f = 1 - (now - a.t) / 280;
        streak(ctx, a.x, a.y, b.x, b.y, a.r * (0.5 + 0.6 * f), f);
      }
      ctx.restore();
      drawBall(ctx, S, x, y, r, 1, now, Math.max(p, 0.5));
      if (toCam && k > 0.75) { ctx.fillStyle = `rgba(230,245,255,${smooth(k, 0.75, 1)})`; ctx.fillRect(0, 0, w, h); }
      return;
    }

    // ---- 爆炸 ----
    if (!S.boomed) { S.boomed = true; assets.sfx?.('soundBoom', 'boom'); }
    const dur = this.duration({ ...o, chargedMs: cm }, 'fire');
    const e = (t - fly) / Math.max(1, dur - fly);
    const cx = S.ex, cy = S.ey;
    const fade = 1 - smooth(e, 0.4, 1);
    const R = (toCam ? h * 0.7 : h * (0.22 + 0.55 * big)) * (0.3 + 0.7 * smooth(e, 0, 0.3));
    ambient(ctx, w, h, cx, cy, R * 0.6, 1.4 * fade, smooth(p, 0, 0.6) * fade);
    shake(ctx, w, h, S, h * 0.045 * big * (1 - smooth(e, 0, 0.7)));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.8);
    g.addColorStop(0, `rgba(255,255,255,${0.8 * fade})`);
    g.addColorStop(0.15, `rgba(170,225,255,${0.55 * fade})`);
    g.addColorStop(0.4, `rgba(50,145,255,${0.42 * fade})`);
    g.addColorStop(0.7, `rgba(20,70,210,${0.22 * fade})`);
    g.addColorStop(1, 'rgba(10,30,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.8, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const ee = clamp01(e * 1.3 - i * 0.14);
      if (ee <= 0 || ee >= 1) continue;
      const rr = (R * 0.8 + h * (0.5 + 0.9 * big)) * smooth(ee, 0, 1);
      glowStroke(ctx, (c) => c.arc(cx, cy, rr, 0, TAU), h * (0.03 + 0.03 * big), (1 - ee) * (i ? 0.45 : 0.9), [90, 180, 255], [235, 250, 255]);
    }
    if (!S.debris) S.debris = Array.from({ length: Math.round(60 + 140 * big) }, () => ({ a: Math.random() * TAU, v: (0.3 + Math.random()) * h * (0.6 + big), s: 1 + Math.random() * 2.5, l: 0.04 + Math.random() * 0.09 }));
    const de = smooth(e, 0, 0.75);
    ctx.lineCap = 'round';
    for (const d of S.debris) {
      const dd = d.v * de, x = cx + Math.cos(d.a) * dd, y = cy + Math.sin(d.a) * dd, L = d.l * h * (1 - de);
      ctx.strokeStyle = `rgba(190,235,255,${0.8 * fade})`; ctx.lineWidth = d.s;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(d.a) * L, y - Math.sin(d.a) * L); ctx.stroke();
    }
    ctx.restore();
    const flash = (1 - smooth(e, 0, 0.2)) * (0.4 + 0.35 * big);
    if (flash > 0.01) { ctx.fillStyle = `rgba(235,248,255,${flash})`; ctx.fillRect(0, 0, w, h); }
  },
};

function power(o, ms) { return clamp01(ms / (o.chargeMs ?? 8000)); }

// 融進畫面：整個畫面變暗偏藍，再用球當光源打一層藍白光（球在上面，所以人和背景是從上面被照亮）
function ambient(ctx, w, h, x, y, r, light, dark) {
  ctx.save();
  if (dark > 0.01) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgba(70,95,160,${0.55 * dark})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (light > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    const l = Math.min(1.5, light), L = r * 2.6 + h * 0.75;
    const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, L);
    g.addColorStop(0, `rgba(150,215,255,${0.3 * l})`);
    g.addColorStop(0.35, `rgba(60,140,240,${0.18 * l})`);
    g.addColorStop(1, 'rgba(10,40,140,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function shake(ctx, w, h, S, amp) {
  if (amp < 0.5) return;
  if (!S.buf || S.buf.width !== w || S.buf.height !== h) { S.buf = new OffscreenCanvas(w, h); S.bctx = S.buf.getContext('2d'); }
  S.bctx.globalCompositeOperation = 'copy';
  S.bctx.drawImage(ctx.canvas, 0, 0);
  const dx = (Math.random() * 2 - 1) * amp, dy = (Math.random() * 2 - 1) * amp;
  const z = 1 + (2 * amp) / Math.min(w, h);
  ctx.drawImage(S.buf, dx - (w * (z - 1)) / 2, dy - (h * (z - 1)) / 2, w * z, h * z);
}

function glowStroke(ctx, path, width, a, col, core) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pass = (lw, c, al) => { ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${al})`; ctx.lineWidth = lw; ctx.beginPath(); path(ctx); ctx.stroke(); };
  pass(width * 2.4, col, 0.12 * a);
  pass(width, col, 0.35 * a);
  pass(width * 0.35, core, 0.9 * a);
  ctx.restore();
}

function streak(ctx, x0, y0, x1, y1, r, a) {
  if (a <= 0.01 || r < 0.5) return;
  ctx.lineCap = 'round';
  const pass = (lw, c) => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  pass(r * 2, `rgba(50,130,255,${0.25 * a})`);
  pass(r, `rgba(160,220,255,${0.35 * a})`);
  pass(r * 0.35, `rgba(245,252,255,${0.5 * a})`);
}

// 集中線：從畫面外指向球的細長光楔，靠球那端亮、往外淡掉；每 70ms 換一組（閃動感）
function focusLines(ctx, w, h, S, r, a, n, now) {
  if (a <= 0.01) return;
  const seed = Math.floor(now / 70);
  if (S.flT !== seed || !S.fl || S.fl.length !== n) {
    S.flT = seed;
    S.fl = Array.from({ length: n }, () => ({ ang: Math.random() * TAU, in: 1.05 + Math.pow(Math.random(), 1.5) * 1.6 * (1 - 0.7 * clamp01(r / h)), wd: 0.004 + Math.random() * 0.012, a: 0.4 + Math.random() * 0.6 }));
  }
  const L = Math.hypot(w, h) * 1.2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of S.fl) {
    const r0 = r * f.in + h * 0.02, c = Math.cos(f.ang), s = Math.sin(f.ang);
    const x0 = S.x + c * r0, y0 = S.y + s * r0;
    const half = L * f.wd;
    const g = ctx.createLinearGradient(x0, y0, S.x + c * (r0 + h * 0.7), S.y + s * (r0 + h * 0.7));
    g.addColorStop(0, `rgba(220,240,255,${0.32 * a * f.a})`);
    g.addColorStop(0.4, `rgba(120,190,255,${0.12 * a * f.a})`);
    g.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(S.x + c * L - s * half, S.y + s * L + c * half);
    ctx.lineTo(S.x + c * L + s * half, S.y + s * L - c * half);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// 晶點的樣子（預先畫好一張小圖，每顆用 drawImage，比較省）：柔光＋四芒星（十字光芒）
let SPR = null;
function sprite() {
  if (SPR) return SPR;
  const N = 64, m = N / 2;
  SPR = new OffscreenCanvas(N, N);
  const c = SPR.getContext('2d');
  c.globalCompositeOperation = 'lighter';
  let g = c.createRadialGradient(m, m, 0, m, m, m * 0.55);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(200,235,255,0.75)'); g.addColorStop(0.5, 'rgba(80,160,255,0.22)'); g.addColorStop(1, 'rgba(40,100,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, N, N);
  for (const [dx, dy, len] of [[1, 0, 1], [0, 1, 1], [0.707, 0.707, 0.45], [0.707, -0.707, 0.45]]) {
    const lg = c.createLinearGradient(m - dx * m * len, m - dy * m * len, m + dx * m * len, m + dy * m * len);
    lg.addColorStop(0, 'rgba(150,210,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(150,210,255,0)');
    c.strokeStyle = lg; c.lineWidth = len > 0.5 ? 2.2 : 1.4;
    c.beginPath(); c.moveTo(m - dx * m * len, m - dy * m * len); c.lineTo(m + dx * m * len, m + dy * m * len); c.stroke();
  }
  return SPR;
}

// 發亮的晶點：四面八方（50% 從畫面下方、15% 左右兩側、35% 就在球附近）彎彎地飛進球裡；球越大越多、越快
//   out＝取消／丟出去時往外散
function crystals(ctx, w, h, S, dt, p, r, alpha = 1) {
  S.cry ||= [];
  if (p > 0) {
    S.cacc = (S.cacc || 0) + (18 + 260 * p) * dt;
    while (S.cacc >= 1 && S.cry.length < 320) {
      S.cacc -= 1;
      const u = Math.random();
      let x, y;
      if (u < 0.5) { x = Math.random() * w; y = h * (1.02 + Math.random() * 0.08); }
      else if (u < 0.65) { x = Math.random() < 0.5 ? -w * 0.03 : w * 1.03; y = h * (0.25 + Math.random() * 0.75); }
      else { const a = Math.random() * TAU, d = r * (1.05 + Math.random() * (1.8 - 1.2 * clamp01(r / h))) + h * 0.03; x = S.x + Math.cos(a) * d; y = S.y + Math.sin(a) * d; }
      const dx = S.x - x, dy = S.y - y, len = Math.hypot(dx, dy) || 1;
      const bend = (Math.random() - 0.5) * 0.7 * len; // 彎曲的路徑（像被吸過去）
      S.cry.push({
        sx: x, sy: y, cx: x + dx * 0.45 - (dy / len) * bend, cy: y + dy * 0.45 + (dx / len) * bend,
        u: 0, dur: (0.7 + Math.random() * 1.1) * (1.2 - 0.5 * p) * Math.min(1.4, 0.5 + len / h),
        s: (0.5 + Math.random() * 1.1) * h * (0.018 + 0.012 * p), ph: Math.random() * TAU, px: x, py: y, out: false, vx: 0, vy: 0,
      });
    }
  }
  if (alpha <= 0.01 && !S.cry.length) return;
  const spr = sprite();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const keep = [];
  for (const c of S.cry) {
    let x, y;
    if (c.out) {
      if (!c.vx && !c.vy) { const dx = c.px - S.x, dy = c.py - S.y, d = Math.hypot(dx, dy) || 1; c.vx = dx / d * h * 0.8; c.vy = dy / d * h * 0.8; }
      x = c.px + c.vx * dt; y = c.py + c.vy * dt; c.vx *= 1 - dt * 1.5; c.vy *= 1 - dt * 1.5;
      c.fade = (c.fade ?? 1) - dt * 2;
      if (c.fade <= 0) continue;
    } else {
      c.u += dt / c.dur;
      if (c.u >= 1) continue; // 被吸進球裡
      const e = Math.pow(c.u, 1.7), q = 1 - e;
      // 二次貝茲：起點 → 控制點 → 球（球會動，終點用現在的球）
      x = q * q * c.sx + 2 * q * e * c.cx + e * e * S.x;
      y = q * q * c.sy + 2 * q * e * c.cy + e * e * S.y;
      const dd = Math.hypot(x - S.x, y - S.y);
      if (dd < r * 0.85) continue;
    }
    keep.push(c);
    const near = c.out ? 0.5 : smooth(1 - Math.hypot(x - S.x, y - S.y) / (r * 3 + h * 0.25), 0, 1); // 越靠近球越亮
    const tw = 0.55 + 0.45 * Math.sin(S.last * 0.012 + c.ph);
    const a = alpha * (c.out ? c.fade : smooth(c.u, 0, 0.12)) * (0.22 + 0.78 * near) * tw;
    if (a > 0.01) {
      // 拖一小段尾巴（往球的方向飛）
      ctx.strokeStyle = `rgba(120,200,255,${0.35 * a})`; ctx.lineWidth = c.s * 0.18;
      ctx.beginPath(); ctx.moveTo(c.px, c.py); ctx.lineTo(x, y); ctx.stroke();
      const s = c.s * (0.5 + 0.7 * near);
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(spr, x - s, y - s, s * 2, s * 2);
      ctx.globalAlpha = 1;
    }
    c.px = x; c.py = y;
  }
  S.cry = keep;
  ctx.restore();
}

// 光團：小畫布上繞圈的光，蓋上球形遮罩，放大疊到球上（球面像在流動）
const PS = 128;
function plasma(S, now, p) {
  if (!S.pc) {
    S.pc = new OffscreenCanvas(PS, PS); S.pctx = S.pc.getContext('2d');
    S.blobs = Array.from({ length: 10 }, () => ({ r: 0.1 + Math.random() * 0.32, sp: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 1), ph: Math.random() * TAU, sz: 0.2 + Math.random() * 0.22, tilt: Math.random() * 0.8 + 0.4, hot: Math.random() < 0.5 }));
  }
  const c = S.pctx, m = PS / 2;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, PS, PS);
  c.globalCompositeOperation = 'lighter';
  const ts = now / 1000 * (0.8 + p);
  for (const b of S.blobs) {
    const a = b.ph + ts * b.sp;
    const x = m + Math.cos(a) * b.r * PS, y = m + Math.sin(a) * b.r * PS * b.tilt;
    const s = b.sz * PS * (0.85 + 0.15 * Math.sin(ts * 3 + b.ph));
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, b.hot ? 'rgba(220,245,255,0.28)' : 'rgba(70,160,255,0.35)');
    g.addColorStop(1, 'rgba(60,140,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
  }
  c.globalCompositeOperation = 'destination-in';
  const mk = c.createRadialGradient(m, m, 0, m, m, m);
  mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(0.75, 'rgba(0,0,0,0.8)'); mk.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = mk; c.fillRect(0, 0, PS, PS);
  return S.pc;
}

// 球本體（全部 lighter，沒有邊線）
function drawBall(ctx, S, x, y, r, a, now, p) {
  if (r < 0.5 || a <= 0.01) return;
  const R = r * (1 + 0.03 * Math.sin(now * 0.025) + 0.02 * (Math.random() - 0.5));
  // 0.14.1 球可以比畫面還大：越大本體越透明，才看得到底下的人（不然整個畫面過曝變白）
  a *= 1 / (1 + 1.4 * Math.max(0, R / ctx.canvas.height - 0.3));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let g = ctx.createRadialGradient(x, y, R * 0.7, x, y, R * 2.6);
  g.addColorStop(0, `rgba(50,140,255,${0.24 * a})`);
  g.addColorStop(0.4, `rgba(20,70,220,${0.14 * a})`);
  g.addColorStop(1, 'rgba(10,30,160,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 2.6, 0, TAU); ctx.fill();
  g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.05);
  g.addColorStop(0, `rgba(255,255,255,${0.6 * a})`);
  g.addColorStop(0.18, `rgba(190,235,255,${0.38 * a})`);
  g.addColorStop(0.55, `rgba(60,160,255,${0.38 * a})`);
  g.addColorStop(0.88, `rgba(25,90,235,${0.34 * a})`);
  g.addColorStop(1, 'rgba(30,90,230,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.05, 0, TAU); ctx.fill();
  ctx.globalAlpha = a;
  ctx.drawImage(plasma(S, now, p), x - R, y - R, R * 2, R * 2);
  ctx.globalAlpha = 1;
  g = ctx.createRadialGradient(x, y, R * 0.72, x, y, R * 1.08);
  g.addColorStop(0, 'rgba(150,220,255,0)');
  g.addColorStop(0.78, `rgba(150,215,255,${0.45 * a})`);
  g.addColorStop(1, 'rgba(90,170,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.08, 0, TAU); ctx.fill();
  ctx.restore();
}
