// 效果：死亡球（弗力札的大招，持續型 continuous）。觸發器見 detectors/death-ball.js
// 0.13.1 重做（使用者：第一版像泡泡糖、有邊框的漫畫貼紙，沒有攻擊的酷感、也沒有龜派氣功的螢光感；火焰不該有）：
//   全部用「光」畫：每一層都是 lighter 疊加的放射漸層／多層粗細描線，沒有描邊、沒有平塗。
//   球＝白熱核心 → 粉紅 → 洋紅 → 紫色光霧；裡面有流動的電漿（小畫布上繞圈的光團，用球形遮罩）；邊緣一圈輪廓光（看得出是球體）；
//   表面竄出的電弧（粗淡＋細亮三層＝發光的線）、繞著球轉的能量流。
//   融進畫面：整個畫面變暗偏紫（天色變暗），再用球當光源打一層粉紫色的光照亮人和背景（球越大照越遠），會閃。
// 階段（引擎）：charge 食指上方的球越集越大、四周的能量被吸進來、光點往上飄、震動漸強
//             fire   往甩的方向飛出去（拖一道光的殘影），在畫面邊緣附近爆炸；往鏡頭丟＝衝到中央、整個畫面被光吞掉再爆炸
//             cancel 球縮小、光散掉

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

export default {
  name: 'deathBall',
  continuous: true,
  blocksOthers: true, // 集氣、飛行中不觸發別的（舉起來的食指會被當成猴子／開槍）
  description: '死亡球：食指舉過頭，指尖上方集出越來越大的洋紅色發光能量球（照亮整個畫面、電弧、電漿流動）；手一甩就往那個方向丟出去爆炸，往鏡頭推就砸向螢幕；手放下沒甩→縮小散掉',
  params: {
    chargeMs: '集氣多久長到最大，預設 7000',
    maxR: '最大的球半徑（畫面高的幾倍），預設 0.42',
    flyMs: '飛出去要多久（最大的球），預設 600；小球比較快',
    boomMs: '爆炸多久，預設 2000',
    cancelMs: '取消時散掉要多久，預設 500',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    if (phase === 'cancel') return o.cancelMs ?? 500;
    const p = power(o, o.chargedMs ?? 0);
    return Math.round((o.flyMs ?? 600) * (0.55 + 0.45 * p) + (o.boomMs ?? 2000) * (0.6 + 0.4 * p));
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    const phase = assets.phase || 'charge';
    const minR = h * 0.02, maxR = h * (o.maxR ?? 0.42);
    const radius = (p) => minR + (maxR - minR) * Math.pow(p, 0.85);

    // 指尖位置：平滑跟著手，往前預估一點補偵測延遲
    const ball = assets.live?.ball;
    if (ball && (phase === 'charge' || S.tx == null)) {
      const bx = ball.x * h, by = ball.y * h;
      if (ball !== S.lb) {
        if (S.lb && now > S.lbt) { const k = 1000 / (now - S.lbt); S.vx = Math.max(-2 * h, Math.min(2 * h, (bx - S.lbx) * k)); S.vy = Math.max(-2 * h, Math.min(2 * h, (by - S.lby) * k)); }
        S.lb = ball; S.lbt = now; S.lbx = bx; S.lby = by;
      }
      const lead = Math.max(0, 0.1 - (now - S.lbt) / 1000);
      const gx = bx + (S.vx || 0) * lead, gy = by + (S.vy || 0) * lead;
      if (S.tx == null) { S.tx = gx; S.ty = gy; }
      const k = 1 - Math.exp(-dt * 14);
      S.tx += (gx - S.tx) * k; S.ty += (gy - S.ty) * k;
    }
    if (S.tx == null) { S.tx = w / 2; S.ty = h * 0.55; }

    if (phase === 'charge') {
      const p = power(o, t);
      S.p = p;
      const r = radius(p);
      // 球浮在指尖上方，太高就往下壓（球至少露出大半）
      S.x = S.tx; S.y = Math.max(S.ty - r * 1.05, r * 0.3);
      S.r = r;
      shake(ctx, w, h, S, h * (0.001 + 0.01 * p * p));
      const pulse = 0.9 + 0.1 * Math.sin(now * 0.02) + 0.05 * (Math.random() - 0.5);
      ambient(ctx, w, h, S.x, S.y, r, (0.35 + 0.65 * smooth(p, 0, 0.6)) * pulse, smooth(p, 0, 0.7));
      rays(ctx, w, h, S, r, smooth(p, 0.15, 0.9), now);
      motes(ctx, w, h, S, dt, p);
      inflow(ctx, S, dt, p, r, h);
      drawBall(ctx, S, S.x, S.y, r, 0.8 + 0.2 * p, now, p);
      return;
    }

    if (phase === 'cancel') {
      const q = clamp01(t / (o.cancelMs ?? 500));
      const r = (S.r ?? minR) * (1 - smooth(q, 0, 1));
      ambient(ctx, w, h, S.x, S.y, S.r ?? minR, (1 - q) * 0.6, smooth(S.p ?? 0, 0, 0.7) * (1 - q));
      for (const pt of S.parts || []) pt.out = true;
      inflow(ctx, S, dt, 0, r, h, 1 - q);
      motes(ctx, w, h, S, dt, 0, 1 - q);
      if (r > 1) drawBall(ctx, S, S.x, S.y, r, 1 - q, now, (S.p ?? 0) * (1 - q));
      return;
    }

    // ---- fire ----
    const cm = S.chargedMs ?? (S.p ?? 0) * (o.chargeMs ?? 7000);
    const p = power(o, cm);
    const r0 = S.r ?? radius(p);
    const aim = S.aim || { dx: 0, dy: 1, k: 1 };
    const toCam = aim.k < 0.5;
    const fly = (o.flyMs ?? 600) * (0.55 + 0.45 * p) * (toCam ? 0.85 : 1);
    if (S.x0 == null) {
      S.x0 = S.x ?? S.tx; S.y0 = S.y ?? S.ty;
      if (toCam) { S.ex = w / 2; S.ey = h / 2; }
      else {
        // 沿甩的方向飛到畫面邊緣附近（爆炸看得到）
        const { dx, dy } = aim;
        const tx = dx > 0.01 ? (w * 0.88 - S.x0) / dx : dx < -0.01 ? (w * 0.12 - S.x0) / dx : Infinity;
        const ty = dy > 0.01 ? (h * 0.85 - S.y0) / dy : dy < -0.01 ? (h * 0.15 - S.y0) / dy : Infinity;
        const d = Math.max(h * 0.25, Math.min(tx, ty));
        S.ex = S.x0 + dx * d; S.ey = S.y0 + dy * d;
      }
      S.trail = [];
    }
    const big = 0.3 + 0.7 * p;
    if (t < fly) {
      const k = clamp01(t / fly);
      const e = toCam ? k * k * k : 1 - Math.pow(1 - k, 2.2); // 往外丟：一出手就很快；往鏡頭：越來越快衝過來
      const x = S.x0 + (S.ex - S.x0) * e, y = S.y0 + (S.ey - S.y0) * e;
      const r = toCam ? r0 + (Math.hypot(w, h) * 0.7 - r0) * k * k * k : r0;
      ambient(ctx, w, h, x, y, r, 1, smooth(p, 0, 0.7));
      shake(ctx, w, h, S, h * 0.012 * big);
      // 光的殘影：沿著飛過的路留下一串淡掉的光
      S.trail.push({ x, y, r, t: now });
      S.trail = S.trail.filter((q) => now - q.t < 260);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < S.trail.length; i++) {
        const a = S.trail[i - 1], b = S.trail[i], f = 1 - (now - a.t) / 260;
        streak(ctx, a.x, a.y, b.x, b.y, a.r * (0.5 + 0.6 * f), f);
      }
      if (!toCam) streak(ctx, S.x0, S.y0, x, y, r * 0.35, 0.35 * (1 - k)); // 從手上拉出去的光
      ctx.restore();
      drawBall(ctx, S, x, y, r, 1, now, Math.max(p, 0.5));
      if (toCam && k > 0.8) { ctx.fillStyle = `rgba(255,225,250,${smooth(k, 0.8, 1)})`; ctx.fillRect(0, 0, w, h); }
      return;
    }

    // ---- 爆炸 ----
    if (!S.boomed) { S.boomed = true; assets.sfx?.('soundBoom', 'boom'); }
    const dur = this.duration({ ...o, chargedMs: cm }, 'fire');
    const e = (t - fly) / Math.max(1, dur - fly); // 0~1
    const cx = S.ex, cy = S.ey;
    const fade = 1 - smooth(e, 0.4, 1);
    const R = (toCam ? h * 0.9 : h * (0.22 + 0.7 * big)) * (0.3 + 0.7 * smooth(e, 0, 0.3));
    ambient(ctx, w, h, cx, cy, R * 0.6, 1.4 * fade, smooth(p, 0, 0.7) * fade);
    shake(ctx, w, h, S, h * 0.04 * big * (1 - smooth(e, 0, 0.7)));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 光球：白心、粉紅、洋紅、紫色外霧（每一層都是漸層，沒有邊）
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.8);
    g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`);
    g.addColorStop(0.18, `rgba(255,190,245,${0.9 * fade})`);
    g.addColorStop(0.42, `rgba(255,60,200,${0.6 * fade})`);
    g.addColorStop(0.7, `rgba(150,20,190,${0.28 * fade})`);
    g.addColorStop(1, 'rgba(90,0,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.8, 0, TAU); ctx.fill();
    // 衝擊波：發光的圓環
    for (let i = 0; i < 2; i++) {
      const ee = clamp01(e * 1.3 - i * 0.15);
      if (ee <= 0 || ee >= 1) continue;
      const rr = (R * 0.8 + h * (0.5 + 0.9 * big)) * smooth(ee, 0, 1);
      glowStroke(ctx, (c) => c.arc(cx, cy, rr, 0, TAU), h * (0.03 + 0.03 * big), (1 - ee) * (i ? 0.5 : 0.9), [255, 80, 220], [255, 220, 250]);
    }
    // 光的碎片往外噴
    if (!S.debris) S.debris = Array.from({ length: Math.round(50 + 120 * big) }, () => ({ a: Math.random() * TAU, v: (0.3 + Math.random()) * h * (0.6 + big), s: 1 + Math.random() * 2.5, l: 0.04 + Math.random() * 0.08 }));
    const de = smooth(e, 0, 0.75);
    ctx.lineCap = 'round';
    for (const d of S.debris) {
      const dd = d.v * de, x = cx + Math.cos(d.a) * dd, y = cy + Math.sin(d.a) * dd, L = d.l * h * (1 - de);
      ctx.strokeStyle = `rgba(255,170,240,${0.8 * fade})`; ctx.lineWidth = d.s;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(d.a) * L, y - Math.sin(d.a) * L); ctx.stroke();
    }
    ctx.restore();
    // 爆炸中心竄出的電弧
    if (fade > 0.05) bolts(ctx, S, cx, cy, R * 0.5, now, fade, 6, 1.6);
    // 一開始畫面閃白
    const flash = (1 - smooth(e, 0, 0.22)) * (0.55 + 0.4 * big);
    if (flash > 0.01) { ctx.fillStyle = `rgba(255,236,252,${flash})`; ctx.fillRect(0, 0, w, h); }
  },
};

function power(o, ms) { return clamp01(ms / (o.chargeMs ?? 7000)); }

// 融進畫面：先整個畫面變暗偏紫（天色變暗），再用球當光源打一層光照亮人和背景
function ambient(ctx, w, h, x, y, r, light, dark) {
  ctx.save();
  if (dark > 0.01) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgba(120,70,150,${0.55 * dark})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (light > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    const l = Math.min(1.5, light), L = r * 3 + h * 0.6;
    const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, L);
    g.addColorStop(0, `rgba(255,90,210,${0.3 * l})`);
    g.addColorStop(0.35, `rgba(200,40,190,${0.2 * l})`);
    g.addColorStop(1, 'rgba(80,0,120,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

// 從球往外的放射光（跟龜派氣功同一種，顏色換洋紅）
const RAYS = 36;
function rays(ctx, w, h, S, r, a, now) {
  if (a <= 0.01) return;
  if (!S.rays) S.rays = Array.from({ length: RAYS }, (_, i) => ({ ang: (i + Math.random() * 0.6) / RAYS * TAU, wd: 0.015 + Math.random() * 0.05, a: 0.3 + Math.random() * 0.7, ph: Math.random() * 6 }));
  const L = Math.hypot(w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(S.x, S.y, r * 0.9, S.x, S.y, L * 0.8);
  g.addColorStop(0, `rgba(255,150,240,${0.2 * a})`);
  g.addColorStop(0.3, `rgba(230,70,210,${0.16 * a})`);
  g.addColorStop(1, 'rgba(120,20,180,0)');
  ctx.fillStyle = g;
  const spin = now * 0.00005;
  ctx.beginPath();
  for (const R of S.rays) {
    if (Math.sin(now * 0.011 + R.ph) * 0.5 + 0.5 > R.a + 0.25) continue;
    const an = R.ang + spin;
    ctx.moveTo(S.x + Math.cos(an) * r * 0.9, S.y + Math.sin(an) * r * 0.9);
    ctx.lineTo(S.x + Math.cos(an - R.wd) * L, S.y + Math.sin(an - R.wd) * L);
    ctx.lineTo(S.x + Math.cos(an + R.wd) * L, S.y + Math.sin(an + R.wd) * L);
    ctx.closePath();
  }
  ctx.fill();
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

// 發光的線：同一條路徑畫三次（粗淡洋紅 → 中粉紅 → 細白），疊加起來就是螢光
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

// 一段光帶（殘影用）
function streak(ctx, x0, y0, x1, y1, r, a) {
  if (a <= 0.01 || r < 0.5) return;
  ctx.lineCap = 'round';
  const pass = (lw, c) => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  pass(r * 2, `rgba(230,50,200,${0.25 * a})`);
  pass(r, `rgba(255,170,240,${0.35 * a})`);
  pass(r * 0.35, `rgba(255,245,255,${0.5 * a})`);
}

// 電漿：小畫布上一堆繞圈的光團，蓋上球形遮罩（中間亮、往邊緣淡），之後放大疊到球上
const PS = 128;
function plasma(S, now, p) {
  if (!S.pc) {
    S.pc = new OffscreenCanvas(PS, PS); S.pctx = S.pc.getContext('2d');
    S.blobs = Array.from({ length: 11 }, () => ({ r: 0.1 + Math.random() * 0.32, sp: (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 1.4), ph: Math.random() * TAU, sz: 0.18 + Math.random() * 0.22, tilt: Math.random() * 0.8 + 0.4, hot: Math.random() < 0.4 }));
  }
  const c = S.pctx, m = PS / 2;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, PS, PS);
  c.globalCompositeOperation = 'lighter';
  const ts = now / 1000 * (1 + p);
  for (const b of S.blobs) {
    const a = b.ph + ts * b.sp;
    const x = m + Math.cos(a) * b.r * PS, y = m + Math.sin(a) * b.r * PS * b.tilt;
    const s = b.sz * PS * (0.85 + 0.15 * Math.sin(ts * 3 + b.ph));
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, b.hot ? 'rgba(255,230,255,0.35)' : 'rgba(255,80,215,0.35)');
    g.addColorStop(1, 'rgba(255,60,200,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
  }
  c.globalCompositeOperation = 'destination-in';
  const mk = c.createRadialGradient(m, m, 0, m, m, m);
  mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(0.75, 'rgba(0,0,0,0.8)'); mk.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = mk; c.fillRect(0, 0, PS, PS);
  return S.pc;
}

// 表面竄出的電弧：從球面往外彎彎曲曲，每 60ms 換一次形狀；發光三層
function bolts(ctx, S, x, y, r, now, a, n, reach) {
  const seedT = Math.floor(now / 60);
  if (S.boltT !== seedT || !S.boltList || S.boltList.length !== n) {
    S.boltT = seedT;
    S.boltList = Array.from({ length: n }, () => {
      let ang = Math.random() * TAU, d = r * (0.85 + Math.random() * 0.1);
      const len = r * (0.3 + Math.random() * reach * 0.6), segs = 6;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        pts.push([Math.cos(ang) * d, Math.sin(ang) * d]);
        ang += (Math.random() - 0.5) * 0.5; d += len / segs * (0.6 + Math.random() * 0.8);
      }
      return { pts, show: Math.random() < 0.75 };
    });
  }
  const lw = Math.max(1.2, r * 0.035);
  for (const b of S.boltList) {
    if (!b.show) continue;
    glowStroke(ctx, (c) => { c.moveTo(x + b.pts[0][0], y + b.pts[0][1]); for (const q of b.pts) c.lineTo(x + q[0], y + q[1]); }, lw, a, [255, 60, 210], [255, 235, 255]);
  }
}

// 球本體（全部 lighter，沒有邊線）
function drawBall(ctx, S, x, y, r, a, now, p) {
  if (r < 0.5 || a <= 0.01) return;
  const R = r * (1 + 0.04 * Math.sin(now * 0.035) + 0.03 * (Math.random() - 0.5));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // 外面的紫色光霧
  let g = ctx.createRadialGradient(x, y, R * 0.7, x, y, R * 2.8);
  g.addColorStop(0, `rgba(230,40,200,${0.28 * a})`);
  g.addColorStop(0.4, `rgba(160,20,190,${0.18 * a})`);
  g.addColorStop(1, 'rgba(90,0,150,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 2.8, 0, TAU); ctx.fill();
  // 球體：白熱核心 → 粉紅 → 洋紅，邊緣淡出
  g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.05);
  g.addColorStop(0, `rgba(255,245,255,${0.85 * a})`);
  g.addColorStop(0.14, `rgba(255,150,238,${0.6 * a})`);
  g.addColorStop(0.5, `rgba(235,40,195,${0.5 * a})`);
  g.addColorStop(0.85, `rgba(170,15,175,${0.35 * a})`);
  g.addColorStop(1, 'rgba(160,10,170,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.05, 0, TAU); ctx.fill();
  // 電漿在裡面流動
  ctx.globalAlpha = a;
  ctx.drawImage(plasma(S, now, p), x - R, y - R, R * 2, R * 2);
  ctx.globalAlpha = 1;
  // 邊緣輪廓光（球體感）
  g = ctx.createRadialGradient(x, y, R * 0.72, x, y, R * 1.08);
  g.addColorStop(0, 'rgba(255,120,230,0)');
  g.addColorStop(0.75, `rgba(255,150,240,${0.45 * a})`);
  g.addColorStop(1, 'rgba(255,80,220,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 1.08, 0, TAU); ctx.fill();
  ctx.restore();
  // 繞著球轉的能量流（傾斜的發光弧，各轉各的）
  for (let i = 0; i < 3; i++) {
    const rot = now * 0.0012 * (i % 2 ? -1 : 1) * (1 + i * 0.3) + i * 2.1;
    const tilt = 0.25 + 0.15 * i, rr = R * (1.12 + 0.1 * i), a0 = now * 0.003 * (1 + i * 0.4) + i * 1.7;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    glowStroke(ctx, (c) => {
      for (let k = 0; k <= 16; k++) {
        const an = a0 + (k / 16) * 2.2, px = Math.cos(an) * rr, py = Math.sin(an) * rr * tilt;
        c[k ? 'lineTo' : 'moveTo'](x + px * cs - py * sn, y + px * sn + py * cs);
      }
    }, Math.max(1, R * 0.04), a * (0.3 + 0.5 * p), [230, 60, 210], [255, 220, 250]);
  }
  // 電弧（集越久越多越長）
  bolts(ctx, S, x, y, R, now, a * (0.4 + 0.6 * p), Math.round(3 + 6 * p), 0.6 + 0.8 * p);
}

// 集氣：周圍的能量被吸進球裡（發光的細線）；out＝取消時往外散
function inflow(ctx, S, dt, p, r, h, alpha = 1) {
  S.parts ||= [];
  if (p > 0) {
    S.acc = (S.acc || 0) + (25 + 160 * p) * dt;
    while (S.acc >= 1 && S.parts.length < 200) {
      S.acc -= 1;
      const a = Math.random() * TAU, d = r * (1.8 + Math.random() * 1.6) + h * 0.15;
      S.parts.push({ a, d, v: d * (0.5 + Math.random() * 0.6), s: 0.8 + Math.random() * 2, w: (Math.random() - 0.5) * 1.5 });
    }
  }
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const keep = [];
  for (const q of S.parts) {
    const d0 = q.d, a0 = q.a;
    if (q.out) q.d += q.v * dt * 1.5;
    else { q.v *= 1 + dt * 2.5; q.d -= q.v * dt; q.a += q.w * dt; }
    if (!q.out && q.d <= r * 0.9) continue;
    keep.push(q);
    const x = S.x + Math.cos(q.a) * q.d, y = S.y + Math.sin(q.a) * q.d;
    const tail = d0 + Math.abs(d0 - q.d) * 1.5;
    const x0 = S.x + Math.cos(a0) * tail, y0 = S.y + Math.sin(a0) * tail;
    ctx.strokeStyle = `rgba(255,90,220,${0.35 * alpha})`; ctx.lineWidth = q.s * 2.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
    ctx.strokeStyle = `rgba(255,220,250,${0.85 * alpha})`; ctx.lineWidth = q.s * 0.8;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
  }
  S.parts = keep;
  ctx.restore();
}

// 集氣：畫面裡的小光點慢慢往上飄、閃爍
function motes(ctx, w, h, S, dt, p, alpha = 1) {
  S.motes ||= [];
  S.macc = (S.macc || 0) + 14 * p * dt;
  while (S.macc >= 1 && S.motes.length < 60) {
    S.macc -= 1;
    S.motes.push({ x: Math.random() * w, y: h * (0.5 + Math.random() * 0.55), v: h * (0.03 + Math.random() * 0.06), s: h * (0.003 + Math.random() * 0.006), ph: Math.random() * TAU, life: 0 });
  }
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  S.motes = S.motes.filter((m) => m.y > -10 && m.life < 4);
  for (const m of S.motes) {
    m.y -= m.v * dt; m.life += dt; m.x += Math.sin(m.life * 2 + m.ph) * 0.4;
    const tw = (0.5 + 0.5 * Math.sin(m.life * 6 + m.ph)) * smooth(m.life, 0, 0.5) * (1 - smooth(m.life, 3, 4)) * alpha;
    if (tw <= 0.01) continue;
    const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.s * 4);
    g.addColorStop(0, `rgba(255,230,250,${0.9 * tw})`); g.addColorStop(0.3, `rgba(255,90,220,${0.4 * tw})`); g.addColorStop(1, 'rgba(200,0,200,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, m.s * 4, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
