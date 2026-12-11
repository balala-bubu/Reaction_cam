// 效果：龜派氣功（持續型／有狀態，continuous: true）。觸發器見 detectors/kamehameha.js
// 階段由引擎管（見 engine.js 的「持續型效果」）：
//   charge  一直集氣，直到往前推或放掉手勢。兩掌之間的藍色能量球越來越大（最大＝兩掌之間），
//           周圍粒子被吸進去、越來越多，畫面微震漸強。位置跟著手（assets.live.ball）。
//   fire    往前推：能量球飛到畫面中央 → 依集氣量爆炸（閃光、衝擊波、碎光、強震），淡出。
//           手的開口朝某個方向（state.aim.k 大）→ 拖著光束往那個方向飛，在靠近畫面邊緣的地方爆炸。
//   cancel  手打開放掉、沒有推：能量球縮小消失，粒子散掉。
// state：每次觸發一份（引擎給），存粒子、平滑後的位置；state.chargedMs＝發射前集氣了多久（引擎填）。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const MAXP = 260;

export default {
  name: 'kamehameha',
  continuous: true,
  blocksOthers: true, // 0.9.8：集氣／發射中不觸發別的（捧球的手常被當成手槍往上翹）
  stackable: true, // 0.9.6：可以跟其他可疊加效果（蜘蛛絲、開槍、龜派氣功）同時在畫面上
  description: '龜派氣功：集氣時兩掌間藍色能量球變大、粒子吸入、畫面微震；往前推→飛到畫面中央爆炸（越久越大）；手放開→縮小取消',
  params: {
    chargeMs: '集氣多久到最大，預設 3000',
    fireMs: '發射＋爆炸要多久（最大能量時），預設 2200',
    cancelMs: '取消時縮小要多久，預設 500',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    if (phase === 'cancel') return o.cancelMs ?? 500;
    const p = power(o, o.chargedMs ?? 0);
    return Math.round((o.fireMs ?? 2200) * (0.6 + 0.4 * p));
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    S.parts ||= [];
    const phase = assets.phase || 'charge';
    const ball = assets.live?.ball;
    // 能量球位置：平滑跟著手（座標乘畫面高度就是像素）
    if (ball) {
      const bx = ball.x * h, by = ball.y * h, br = ball.r * h;
      // 偵測結果比畫面慢（手部模型約每秒 7 次）：用速度往前預估約 0.12 秒，特效才跟得上手
      if (ball !== S.lb) {
        if (S.lb && S.lbt != null && now > S.lbt) {
          const k = 1000 / (now - S.lbt);
          S.vx = Math.max(-3 * h, Math.min(3 * h, (bx - S.lbx) * k)); S.vy = Math.max(-3 * h, Math.min(3 * h, (by - S.lby) * k));
        }
        S.lb = ball; S.lbt = now; S.lbx = bx; S.lby = by;
      }
      const lead = Math.min(0.12, Math.max(0, 0.12 - (now - S.lbt) / 1000));
      const gx = bx + (S.vx || 0) * lead, gy = by + (S.vy || 0) * lead;
      if (S.x == null) { S.x = bx; S.y = by; S.maxR = br; }
      else if (phase === 'charge' || (phase === 'fire' && t < 500)) {
        const k = 1 - Math.exp(-dt * (phase === 'fire' ? 25 : 16));
        S.x += (gx - S.x) * k; S.y += (gy - S.y) * k;
        if (phase === 'charge') S.maxR += (br - S.maxR) * k;
      }
    }
    if (S.x == null) { S.x = w / 2; S.y = h * 0.6; S.maxR = h * 0.08; }

    if (phase === 'charge') {
      const p = power(o, t);
      S.p = p;
      const r = S.maxR * (0.12 + 0.88 * smooth(p, 0, 1));
      shake(ctx, w, h, S, h * (0.002 + 0.01 * p * p));
      tint(ctx, w, h, 0.32 * smooth(p, 0.05, 0.8));
      rays(ctx, w, h, S, r, smooth(p, 0.1, 0.9), now);
      spawn(S, dt, 25 + 220 * p, S.maxR * (2.2 + 2 * p) + h * 0.05);
      drawParts(ctx, S, dt, 1, r);
      drawBall(ctx, S.x, S.y, r, 0.75 + 0.25 * p, now);
      return;
    }

    if (phase === 'cancel') {
      const q = clamp01(t / (o.cancelMs ?? 500));
      const r0 = S.maxR * (0.12 + 0.88 * smooth(S.p ?? 0, 0, 1));
      tint(ctx, w, h, 0.32 * smooth(S.p ?? 0, 0.05, 0.8) * (1 - q));
      rays(ctx, w, h, S, r0 * (1 - q), smooth(S.p ?? 0, 0.1, 0.9) * (1 - q), now);
      for (const pt of S.parts) { pt.out = true; }
      drawParts(ctx, S, dt, 1 - q, 0);
      drawBall(ctx, S.x, S.y, r0 * (1 - smooth(q, 0, 1)), 1 - q, now);
      return;
    }

    // fire：0 ~ travel 氣功波從「現在的手」沿著手的開口方向射出去（手和方向一直跟著更新）；之後在終點爆炸
    const cm = S.chargedMs ?? (S.p ?? 0) * (o.chargeMs ?? 3000);
    const p = power(o, cm);
    const dur = this.duration({ ...o, chargedMs: cm }, 'fire');
    // 方向：一開始用發射那一刻的，之後跟著手（assets.live.aim）平滑更新；k 0＝往螢幕（中央）、1＝朝某個方向
    const la = assets.live?.aim;
    if (!S.dir) S.dir = S.aim ? { ...S.aim } : { dx: 0, dy: -1, k: 0 };
    if (la && t < 400) {
      const kk = 1 - Math.exp(-dt * 12);
      S.dir.dx += (la.dx - S.dir.dx) * kk; S.dir.dy += (la.dy - S.dir.dy) * kk; S.dir.k += (la.k - S.dir.k) * kk;
      const n = Math.hypot(S.dir.dx, S.dir.dy) || 1; S.dir.dx /= n; S.dir.dy /= n;
    }
    const ak = S.dir.k;
    const travel = 240 + 160 * ak;
    const r0 = S.maxR * (0.12 + 0.88 * smooth(p, 0, 1));
    if (t < travel || S.ex == null) {
      // 終點：往螢幕 → 畫面中央；朝某方向 → 沿方向到快碰到畫面邊緣
      let cx = w / 2, cy = h / 2;
      if (ak > 0) {
        const { dx, dy } = S.dir;
        const tx = dx > 0.01 ? (w * 0.94 - S.x) / dx : dx < -0.01 ? (w * 0.06 - S.x) / dx : Infinity;
        const ty = dy > 0.01 ? (h * 0.92 - S.y) / dy : dy < -0.01 ? (h * 0.08 - S.y) / dy : Infinity;
        const d = Math.max(h * 0.2, Math.min(tx, ty));
        cx += (S.x + dx * d - cx) * ak; cy += (S.y + dy * d - cy) * ak;
      }
      S.ex = cx; S.ey = cy;
    }
    if (t < travel) {
      const k = 1 - Math.pow(1 - clamp01(t / travel), 2); // 一開始就衝得很快
      const x = S.x + (S.ex - S.x) * k, y = S.y + (S.ey - S.y) * k;
      const r = r0 * (1 + (1.2 + 1.5 * (1 - ak)) * k);
      tint(ctx, w, h, 0.32 * smooth(p, 0.05, 0.8));
      rays(ctx, w, h, { ...S, x, y }, r, 0.6 + 0.4 * p, now);
      shake(ctx, w, h, S, h * 0.012 * (0.5 + p));
      // 氣功波：從手到波頭的光束（起點跟著手）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(90,170,255,0.45)';
      ctx.lineWidth = r * 1.7;
      ctx.beginPath(); ctx.moveTo(S.x, S.y); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = 'rgba(150,215,255,0.6)';
      ctx.lineWidth = r * 1.1;
      ctx.beginPath(); ctx.moveTo(S.x, S.y); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,252,255,0.9)';
      ctx.lineWidth = r * 0.45;
      ctx.beginPath(); ctx.moveTo(S.x, S.y); ctx.lineTo(x, y); ctx.stroke();
      ctx.restore();
      drawParts(ctx, S, dt, 1 - k, 0);
      drawBall(ctx, S.x, S.y, r0 * 1.1, 1, now); // 手上還亮著
      drawBall(ctx, x, y, r, 1, now);
      return;
    }
    const cx = S.ex, cy = S.ey;
    tint(ctx, w, h, 0.32 * smooth(p, 0.05, 0.8) * (1 - smooth(t, travel, dur * 0.8)));
    const e = (t - travel) / Math.max(1, dur - travel); // 0~1 爆炸進度
    const big = 0.35 + 0.65 * p;                        // 能量大小 → 爆炸大小
    const R = h * (0.25 + 1.0 * big) * smooth(e, 0, 0.35);
    shake(ctx, w, h, S, h * 0.035 * big * (1 - smooth(e, 0, 0.8)));
    if (!S.debris) {
      S.debris = Array.from({ length: Math.round(60 + 160 * big) }, () => {
        const a = Math.random() * Math.PI * 2, v = (0.4 + Math.random() * 1.2) * h * big;
        return { a, v, s: 1 + Math.random() * 3 };
      });
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 爆炸主體：白心藍邊
    const fade = 1 - smooth(e, 0.45, 1);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, R));
    g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`);
    g.addColorStop(0.35, `rgba(170,225,255,${0.85 * fade})`);
    g.addColorStop(0.7, `rgba(40,120,255,${0.5 * fade})`);
    g.addColorStop(1, 'rgba(20,60,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, R), 0, Math.PI * 2); ctx.fill();
    // 衝擊波圈
    const ring = h * (0.3 + 1.4 * big) * smooth(e, 0, 0.6);
    ctx.strokeStyle = `rgba(190,235,255,${0.7 * (1 - smooth(e, 0.1, 0.7))})`;
    ctx.lineWidth = h * 0.02 * big + 2;
    ctx.beginPath(); ctx.arc(cx, cy, ring, 0, Math.PI * 2); ctx.stroke();
    // 碎光往外飛
    const de = smooth(e, 0, 0.7);
    for (const d of S.debris) {
      const dd = d.v * de, x = cx + Math.cos(d.a) * dd, y = cy + Math.sin(d.a) * dd;
      ctx.fillStyle = `rgba(200,240,255,${0.9 * fade})`;
      ctx.fillRect(x - d.s, y - d.s, d.s * 2, d.s * 2);
    }
    ctx.restore();
    // 一開始整個畫面閃白
    const flash = (1 - smooth(e, 0, 0.25)) * (0.45 + 0.5 * big);
    if (flash > 0.01) { ctx.fillStyle = `rgba(230,245,255,${flash})`; ctx.fillRect(0, 0, w, h); }
  },
};

// 整個畫面染成藍色（動畫裡集氣時那種藍光）
function tint(ctx, w, h, a) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(90,150,255,${a * 1.6})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(20,60,160,${a * 0.6})`;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// 從能量球往外射的放射光（一條條楔形，會閃、慢慢轉）
const RAYS = 40;
function rays(ctx, w, h, S, r, a, now) {
  if (a <= 0.01) return;
  if (!S.rays) S.rays = Array.from({ length: RAYS }, (_, i) => ({ ang: (i + Math.random() * 0.6) / RAYS * Math.PI * 2, wd: 0.02 + Math.random() * 0.07, a: 0.3 + Math.random() * 0.7, ph: Math.random() * 6 }));
  const L = Math.hypot(w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(S.x, S.y, r * 0.8, S.x, S.y, L);
  g.addColorStop(0, `rgba(220,240,255,${0.42 * a})`);
  g.addColorStop(0.35, `rgba(120,190,255,${0.3 * a})`);
  g.addColorStop(1, 'rgba(60,120,255,0)');
  ctx.fillStyle = g;
  const spin = now * 0.00006;
  ctx.beginPath();
  for (const R of S.rays) {
    if (Math.sin(now * 0.012 + R.ph) * 0.5 + 0.5 > R.a + 0.25) continue; // 閃爍：有些光暫時不見
    const an = R.ang + spin;
    ctx.moveTo(S.x + Math.cos(an) * r * 0.8, S.y + Math.sin(an) * r * 0.8);
    ctx.lineTo(S.x + Math.cos(an - R.wd) * L, S.y + Math.sin(an - R.wd) * L);
    ctx.lineTo(S.x + Math.cos(an + R.wd) * L, S.y + Math.sin(an + R.wd) * L);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

// 集氣量 0~1
function power(o, ms) { return clamp01(ms / (o.chargeMs ?? 3000)); }

// 畫面震動：把目前的畫面複製一份，位移後畫回去（邊緣用原本畫面墊著，不會露黑邊）
function shake(ctx, w, h, S, amp) {
  if (amp < 0.5) return;
  if (!S.buf || S.buf.width !== w || S.buf.height !== h) { S.buf = new OffscreenCanvas(w, h); S.bctx = S.buf.getContext('2d'); }
  S.bctx.globalCompositeOperation = 'copy';
  S.bctx.drawImage(ctx.canvas, 0, 0);
  const dx = (Math.random() * 2 - 1) * amp, dy = (Math.random() * 2 - 1) * amp;
  const z = 1 + (2 * amp) / Math.min(w, h); // 稍微放大，邊緣才不會露出來
  ctx.drawImage(S.buf, dx - (w * (z - 1)) / 2, dy - (h * (z - 1)) / 2, w * z, h * z);
}

// 在能量球周圍生新粒子（每秒 rate 個）
function spawn(S, dt, rate, dist) {
  S.acc = (S.acc || 0) + rate * dt;
  while (S.acc >= 1 && S.parts.length < MAXP) {
    S.acc -= 1;
    const a = Math.random() * Math.PI * 2, d = dist * (0.6 + Math.random() * 0.6);
    S.parts.push({ a, d, v: d * (0.5 + Math.random() * 0.6), s: 1 + Math.random() * 2.2, w: (Math.random() - 0.5) * 2 });
  }
  if (S.parts.length >= MAXP) S.acc = 0;
}

// 粒子：往球心吸（越近越快、帶一點旋轉），拖一條短尾巴；out=true 時往外散
function drawParts(ctx, S, dt, alpha, coreR) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const keep = [];
  for (const q of S.parts) {
    const d0 = q.d;
    if (q.out) q.d += q.v * dt * 1.5;
    else { q.v *= 1 + dt * 2.5; q.d -= q.v * dt; q.a += q.w * dt * 1.5; }
    if (!q.out && q.d <= coreR * 0.8) continue; // 被吸進去了
    keep.push(q);
    const x = S.x + Math.cos(q.a) * q.d, y = S.y + Math.sin(q.a) * q.d;
    const x0 = S.x + Math.cos(q.a) * d0, y0 = S.y + Math.sin(q.a) * d0;
    ctx.strokeStyle = `rgba(140,210,255,${0.8 * alpha})`;
    ctx.lineWidth = q.s;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
  }
  S.parts = keep;
  ctx.restore();
}

// 能量球：白心、藍色光暈，邊緣會閃
function drawBall(ctx, x, y, r, a, now) {
  if (r < 0.5 || a <= 0.01) return;
  const flick = 1 + 0.08 * Math.sin(now * 0.05) + 0.05 * (Math.random() - 0.5);
  const R = r * flick;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y, R * 0.5, x, y, R * 2.4);
  glow.addColorStop(0, `rgba(60,150,255,${0.55 * a})`);
  glow.addColorStop(1, 'rgba(30,80,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, R * 2.4, 0, Math.PI * 2); ctx.fill();
  const core = ctx.createRadialGradient(x, y, 0, x, y, R);
  core.addColorStop(0, `rgba(255,255,255,${a})`);
  core.addColorStop(0.45, `rgba(190,235,255,${0.95 * a})`);
  core.addColorStop(0.85, `rgba(70,160,255,${0.8 * a})`);
  core.addColorStop(1, 'rgba(40,110,255,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
