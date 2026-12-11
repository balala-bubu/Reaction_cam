// 效果：死亡球（弗力札的大招，持續型 continuous）。觸發器見 detectors/death-ball.js
// 畫法參考使用者給的 2D 特效教學（Meteor FX 拆成 6 層，平塗色塊＋硬邊、一層疊一層）：
//   ① 球本體：平塗的洋紅色球，下半一塊硬邊暗面、左上一塊硬邊亮面（不是柔和漸層）
//   ② 火焰尾巴（飛行時）：橘色外層＋黃色內層的鋸齒火舌，往飛行反方向拖
//   ③ 粉紅鋸齒能量爆裂：球外圍一圈尖刺狀的能量（集氣越久越大越亂）
//   ④ 淡粉弧形甩尾：繞著球的細長月牙弧線（速度感）
//   ⑤ 藍紫色外圈：歪斜的橢圓線條繞著球，粗細不一像手畫
//   ⑥ 合體：紅色短線火花往外噴、青色星形閃光
// 形狀每 1/12 秒才換一張（「一拍二」的手繪動畫節奏），光暈才是平滑的。
// 階段（引擎）：charge 食指上方的球越集越大、四周的能量被吸進來、地上的碎石往上飄、畫面變暗紅紫、震動漸強
//             fire   往甩的方向飛出去（拖火焰尾巴、空氣環），碰到畫面邊緣附近爆炸；往鏡頭丟＝飛到中央變超大爆炸
//             cancel 球縮小、碎掉散開

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
// 固定種子的亂數：同一張（同一個 step）畫出來的形狀一樣
const rnd = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const STEP = 1000 / 12;

// 色票（平塗）
const C = {
  core: '#ff4fd8', dark: '#b0129a', deep: '#6d0a6a', light: '#ffb3f2', white: '#fff4fd',
  spike: '#ff5ce0', spike2: '#ffc2f4', ring: '#7d6bff', ring2: '#b8adff',
  fire: '#ff6a1a', fire2: '#ffc21a', fire3: '#d93a0b', spark: '#ff2e55', star: '#38e8ff',
};

export default {
  name: 'deathBall',
  continuous: true,
  blocksOthers: true, // 集氣、飛行中不觸發別的（舉起來的食指會被當成猴子／開槍）
  description: '死亡球：食指舉過頭，指尖上方集出越來越大的洋紅色能量球（平塗 2D 特效風）；手一甩就往那個方向丟出去爆炸，往鏡頭推就砸向螢幕；手放下沒甩→縮小散掉',
  params: {
    chargeMs: '集氣多久長到最大，預設 7000',
    maxR: '最大的球半徑（畫面高的幾倍），預設 0.5（比畫面還大也可以）',
    flyMs: '飛出去要多久（最大的球），預設 650；小球比較快',
    boomMs: '爆炸多久，預設 1800',
    cancelMs: '取消時散掉要多久，預設 500',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    if (phase === 'cancel') return o.cancelMs ?? 500;
    const p = power(o, o.chargedMs ?? 0);
    return Math.round((o.flyMs ?? 650) * (0.55 + 0.45 * p) + (o.boomMs ?? 1800) * (0.6 + 0.4 * p));
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    const step = Math.floor(now / STEP);
    const phase = assets.phase || 'charge';
    const minR = h * 0.025, maxR = h * (o.maxR ?? 0.5);
    const radius = (p) => minR + (maxR - minR) * Math.pow(p, 0.9);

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
      // 球浮在指尖上方（球底剛好碰到指尖），太高就往下壓（球至少露出六成）
      S.x = S.tx; S.y = Math.max(S.ty - r * 0.92, r * 0.2);
      S.r = r;
      shake(ctx, w, h, S, h * (0.001 + 0.012 * p * p));
      darken(ctx, w, h, 0.45 * smooth(p, 0, 0.7));
      rocks(ctx, w, h, S, dt, p, step);
      inflow(ctx, S, dt, p, r, h);
      drawBall(ctx, S.x, S.y, r, step, p, now);
      return;
    }

    if (phase === 'cancel') {
      const q = clamp01(t / (o.cancelMs ?? 500));
      const r = (S.r ?? minR) * (1 - smooth(q, 0, 1));
      darken(ctx, w, h, 0.45 * smooth(S.p ?? 0, 0, 0.7) * (1 - q));
      rocks(ctx, w, h, S, dt, 0, step, 1 - q);
      if (!S.bits) S.bits = burstBits(S.x, S.y, S.r ?? minR, 26);
      sparks(ctx, S.bits, dt, 1 - q, h);
      if (r > 1) drawBall(ctx, S.x, S.y, r, step, (S.p ?? 0) * (1 - q), now);
      return;
    }

    // ---- fire ----
    const cm = S.chargedMs ?? (S.p ?? 0) * (o.chargeMs ?? 7000);
    const p = power(o, cm);
    const r0 = S.r ?? radius(p);
    const aim = S.aim || { dx: 0, dy: 1, k: 1 };
    const toCam = aim.k < 0.5;
    const fly = (o.flyMs ?? 650) * (0.55 + 0.45 * p) * (toCam ? 0.8 : 1);
    if (S.x0 == null) {
      S.x0 = S.x ?? S.tx; S.y0 = S.y ?? S.ty;
      if (toCam) { S.ex = w / 2; S.ey = h / 2; }
      else {
        // 沿甩的方向飛到畫面邊緣附近（球心停在邊緣內側一點，爆炸看得到）
        const { dx, dy } = aim;
        const tx = dx > 0.01 ? (w * 0.9 - S.x0) / dx : dx < -0.01 ? (w * 0.1 - S.x0) / dx : Infinity;
        const ty = dy > 0.01 ? (h * 0.88 - S.y0) / dy : dy < -0.01 ? (h * 0.12 - S.y0) / dy : Infinity;
        const d = Math.max(h * 0.25, Math.min(tx, ty));
        S.ex = S.x0 + dx * d; S.ey = S.y0 + dy * d;
      }
    }
    const big = 0.3 + 0.7 * p;
    if (t < fly) {
      const k = clamp01(t / fly);
      const e = toCam ? k * k * k : 1 - Math.pow(1 - k, 1.6) * (1 - k * 0.2); // 往外丟：一開始就快；往鏡頭：越來越快衝過來
      const x = S.x0 + (S.ex - S.x0) * e, y = S.y0 + (S.ey - S.y0) * e;
      const r = toCam ? r0 + (Math.hypot(w, h) * 0.75 - r0) * k * k * k : r0 * (1 + 0.1 * k);
      const vx = S.ex - S.x0, vy = S.ey - S.y0, vl = Math.hypot(vx, vy) || 1;
      const ux = toCam ? 0 : vx / vl, uy = toCam ? -1 : vy / vl;
      darken(ctx, w, h, 0.45 * smooth(p, 0, 0.7));
      shake(ctx, w, h, S, h * 0.01 * big);
      if (!toCam) {
        speedLines(ctx, x, y, r, ux, uy, step, h);
        flameTail(ctx, x, y, r, ux, uy, step, 1);
        airRings(ctx, S, x, y, r, ux, uy, t, now);
        trailSparks(ctx, S, x, y, r, ux, uy, dt, h);
      }
      drawBall(ctx, x, y, r, step, Math.max(p, 0.6), now, toCam ? 0 : 1);
      if (toCam && k > 0.85) { ctx.fillStyle = `rgba(255,230,250,${smooth(k, 0.85, 1)})`; ctx.fillRect(0, 0, w, h); }
      S.fx = x; S.fy = y;
      return;
    }

    // 爆炸
    if (!S.boomed) { S.boomed = true; assets.sfx?.('soundBoom', 'boom'); }
    const dur = this.duration({ ...o, chargedMs: cm }, 'fire');
    const e = (t - fly) / Math.max(1, dur - fly);
    const cx = S.ex, cy = S.ey;
    const fade = 1 - smooth(e, 0.5, 1);
    darken(ctx, w, h, 0.45 * smooth(p, 0, 0.7) * (1 - smooth(e, 0.2, 0.9)));
    shake(ctx, w, h, S, h * 0.04 * big * (1 - smooth(e, 0, 0.7)));
    const R = (toCam ? h * 1.2 : h * (0.25 + 0.75 * big) + r0) * smooth(e, 0, 0.3);
    // 光暈
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, R * 1.6));
    g.addColorStop(0, `rgba(255,220,250,${0.9 * fade})`);
    g.addColorStop(0.4, `rgba(255,70,210,${0.6 * fade})`);
    g.addColorStop(1, 'rgba(120,0,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, R * 1.6), 0, TAU); ctx.fill();
    ctx.restore();
    // ③ 鋸齒爆裂（平塗兩層）＋ 白色核心
    if (fade > 0.02) {
      ctx.save(); ctx.globalAlpha = fade;
      spikes(ctx, cx, cy, R, step, 18, 0.55, 0.75, C.spike, C.deep);
      spikes(ctx, cx, cy, R * 0.72, step + 7, 14, 0.5, 0.6, C.spike2, null);
      ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(cx, cy, R * 0.42 * (1 - smooth(e, 0.3, 0.9)), 0, TAU); ctx.fill();
      ctx.restore();
    }
    // ⑤ 衝擊波：藍紫色手繪橢圓兩圈
    for (let i = 0; i < 2; i++) {
      const ee = clamp01(e * 1.4 - i * 0.18);
      if (ee <= 0 || ee >= 1) continue;
      wobblyRing(ctx, cx, cy, (R + h * 0.6 * big) * smooth(ee, 0, 1) + 4, 0.55 + 0.1 * i, i * 0.4, (1 - ee), h * (0.018 - 0.006 * i) * big + 2, step + i * 3, C.ring);
    }
    // ⑥ 紅色短線火花＋青色星芒
    if (!S.debris) S.debris = burstBits(cx, cy, R * 0.3 + h * 0.05, Math.round(40 + 60 * big), h * (0.8 + big));
    sparks(ctx, S.debris, dt, fade, h);
    const st = 1 - smooth(e, 0, 0.35);
    if (st > 0.01) star(ctx, cx, cy, h * (0.2 + 0.25 * big) * (0.6 + 0.4 * st), C.star, st);
    // 一開始畫面閃白
    const flash = (1 - smooth(e, 0, 0.22)) * (0.5 + 0.45 * big);
    if (flash > 0.01) { ctx.fillStyle = `rgba(255,235,252,${flash})`; ctx.fillRect(0, 0, w, h); }
  },
};

function power(o, ms) { return clamp01(ms / (o.chargeMs ?? 7000)); }

// 整個畫面變暗、偏紅紫（弗力札丟大招時天空變暗的感覺）
function darken(ctx, w, h, a) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(150,60,140,${a})`;
  ctx.fillRect(0, 0, w, h);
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

// 尖刺狀的鋸齒圈（教學第 3 層）：內外點交錯，外點長短不一、還會歪一邊；fill 平塗，outline 有給就描深色邊
function spikes(ctx, x, y, R, seed, n, inner, var_, fill, outline) {
  if (R < 1) return;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + rnd(seed * 3.1 + i) * 0.25;
    const a1 = a0 + (TAU / n) * (0.35 + rnd(seed + i * 7.7) * 0.3);
    const ro = R * (1 + var_ * (rnd(seed * 1.7 + i * 3.3) - 0.3));
    const ri = R * inner * (0.9 + 0.2 * rnd(seed + i * 5.1));
    const a2 = a0 + (TAU / n) * 0.5 * (0.6 + rnd(seed + i * 2.9) * 0.8); // 尖端歪向一邊
    if (i === 0) ctx.moveTo(x + Math.cos(a0) * ri, y + Math.sin(a0) * ri); else ctx.lineTo(x + Math.cos(a0) * ri, y + Math.sin(a0) * ri);
    ctx.lineTo(x + Math.cos(a2) * ro, y + Math.sin(a2) * ro);
    // 尖刺側邊多一個小鋸齒
    const am = (a2 + a1) / 2, rm = (ro + ri) / 2 * (0.85 + rnd(seed + i * 9.3) * 0.3);
    ctx.lineTo(x + Math.cos(am) * rm, y + Math.sin(am) * rm);
    ctx.lineTo(x + Math.cos(a1) * ri, y + Math.sin(a1) * ri);
  }
  ctx.closePath();
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = Math.max(1.5, R * 0.025); ctx.lineJoin = 'miter'; ctx.stroke(); }
  ctx.fillStyle = fill; ctx.fill();
}

// 球（教學第 1、3、4、5 層一起）
// dir＝飛行中（尖刺往後拖）0/1
function drawBall(ctx, x, y, r, step, p, now, flying = 0) {
  if (r < 0.5) return;
  ctx.save();
  // 柔和光暈（只有這層是漸層）
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6);
  glow.addColorStop(0, `rgba(255,60,200,${0.45 + 0.25 * p})`);
  glow.addColorStop(1, 'rgba(160,0,160,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // ③ 粉紅鋸齒能量（外層深色描邊＋內層淺色），集氣越久越長越亂
  const sp = 0.25 + 0.55 * p;
  spikes(ctx, x, y, r * (1.25 + 0.25 * p), step, 13 + Math.round(6 * p), 0.72, sp, C.spike, C.dark);
  spikes(ctx, x, y, r * (1.08 + 0.15 * p), step + 5, 11, 0.8, sp * 0.6, C.spike2, null);
  // ⑤ 藍紫外圈：繞著球轉的歪橢圓（集氣到一半以上才出現）
  const ringA = smooth(p, 0.25, 0.7);
  if (ringA > 0.01) {
    const rot = now * 0.0015;
    wobblyRing(ctx, x, y, r * 1.55, 0.32, rot, ringA, Math.max(2, r * 0.05), step, C.ring);
    wobblyRing(ctx, x, y, r * 1.35, 0.42, -rot * 1.3 + 1.2, ringA * 0.8, Math.max(1.5, r * 0.03), step + 11, C.ring2);
  }
  // ① 球本體：平塗＋硬邊暗面＋硬邊亮面＋白色高光
  const wob = 1 + 0.03 * (rnd(step) - 0.5);
  const R = r * wob;
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.closePath();
  ctx.fillStyle = C.core; ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = C.dark; // 暗面：右下一個偏移的大圓的外面
  ctx.beginPath(); ctx.rect(x - R * 2, y - R * 2, R * 4, R * 4); ctx.arc(x - R * 0.28, y - R * 0.3, R * 1.02, 0, TAU, true); ctx.fill();
  ctx.fillStyle = C.deep; // 更暗的邊
  ctx.beginPath(); ctx.rect(x - R * 2, y - R * 2, R * 4, R * 4); ctx.arc(x - R * 0.12, y - R * 0.14, R * 1.08, 0, TAU, true); ctx.fill();
  ctx.fillStyle = C.light; // 亮面
  ctx.beginPath(); ctx.ellipse(x - R * 0.32, y - R * 0.36, R * 0.5, R * 0.36, -0.6, 0, TAU); ctx.fill();
  // 球面上的能量裂紋（一拍二換形狀）
  ctx.strokeStyle = C.spike2; ctx.lineWidth = Math.max(1, R * 0.035); ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    let a = rnd(step * 1.3 + i * 4.1) * TAU, rr = R * 0.15;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    for (let j = 0; j < 4; j++) { a += (rnd(step + i * 9 + j) - 0.5) * 0.9; rr += R * 0.2; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = C.white; // 高光
  ctx.beginPath(); ctx.ellipse(x - R * 0.42, y - R * 0.46, R * 0.16, R * 0.1, -0.7, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.deep; ctx.lineWidth = Math.max(1.2, R * 0.03);
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
  // ④ 淡粉弧形甩尾：繞著球的月牙
  if (!flying) {
    for (let i = 0; i < 3; i++) {
      const a = rnd(step * 0.7 + i * 2.3) * TAU, len = 0.8 + rnd(step + i) * 0.9, rr = R * (1.35 + 0.35 * rnd(step * 2 + i));
      crescent(ctx, x, y, rr, a, a + len, R * 0.07, 'rgba(255,200,245,0.9)');
    }
  }
  ctx.restore();
}

// 月牙形的細長弧（兩頭尖）
function crescent(ctx, x, y, r, a0, a1, th, color) {
  ctx.beginPath();
  const n = 10;
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n), rr = r + th * Math.sin((i / n) * Math.PI); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * (i / n), rr = r - th * 0.3 * Math.sin((i / n) * Math.PI); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}

// 歪的橢圓線（教學第 5 層）：粗細一段一段不一樣、有缺口，像手畫
function wobblyRing(ctx, x, y, r, flat, rot, alpha, lw, seed, color) {
  if (alpha <= 0.01 || r < 1) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  const n = 28, cs = Math.cos(rot), sn = Math.sin(rot);
  const P = (i) => { const a = (i / n) * TAU, px = Math.cos(a) * r, py = Math.sin(a) * r * flat; return [x + px * cs - py * sn, y + px * sn + py * cs]; };
  for (let i = 0; i < n; i++) {
    if (rnd(seed * 2.3 + i) < 0.12) continue; // 缺口
    const a = P(i), b = P(i + 1);
    ctx.lineWidth = lw * (0.4 + 1.2 * Math.abs(Math.sin((i / n) * Math.PI * 2 + seed * 0.1)));
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  ctx.restore();
}

// ② 火焰尾巴（教學第 2 層）：橘色外層＋黃色內層，鋸齒火舌往後拖
function flameTail(ctx, x, y, r, ux, uy, step, a) {
  const L = r * 3.2;
  const nx = -uy, ny = ux;
  const layer = (len, wid, color, seed) => {
    ctx.beginPath();
    const n = 9;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n, wd = wid * (1 - s) ** 0.8 * (0.75 + 0.5 * rnd(seed + i * 3.7)), bx = x - ux * len * s, by = y - uy * len * s;
      const wave = Math.sin(s * 7 + seed) * wid * 0.25 * s;
      pts.push([bx + nx * (wd + wave), by + ny * (wd + wave)]);
    }
    for (let i = n; i >= 0; i--) {
      const s = i / n, wd = wid * (1 - s) ** 0.8 * (0.75 + 0.5 * rnd(seed * 1.9 + i * 2.1)), bx = x - ux * len * s, by = y - uy * len * s;
      const wave = Math.sin(s * 7 + seed) * wid * 0.25 * s;
      pts.push([bx - nx * (wd - wave), by - ny * (wd - wave)]);
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const q of pts) ctx.lineTo(q[0], q[1]);
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  ctx.save(); ctx.globalAlpha = a;
  ctx.strokeStyle = C.fire3; ctx.lineWidth = Math.max(1.5, r * 0.04);
  layer(L, r * 1.05, C.fire, step); ctx.stroke();
  layer(L * 0.7, r * 0.6, C.fire2, step + 3);
  // 尾巴尖端甩出去的小火塊
  for (let i = 0; i < 3; i++) {
    const s = 0.75 + 0.35 * rnd(step + i * 5), off = (rnd(step * 3 + i) - 0.5) * r * 1.6, sz = r * (0.12 + 0.12 * rnd(step + i));
    const bx = x - ux * L * s + nx * off, by = y - uy * L * s + ny * off;
    ctx.fillStyle = i % 2 ? C.fire2 : C.fire;
    ctx.beginPath(); ctx.moveTo(bx - ux * sz * 2, by - uy * sz * 2); ctx.lineTo(bx + nx * sz, by + ny * sz); ctx.lineTo(bx + ux * sz, by + uy * sz); ctx.lineTo(bx - nx * sz, by - ny * sz); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// 飛行時：空氣環（球前方一直生出藍紫色的橢圓環，留在原地慢慢變大淡掉）
function airRings(ctx, S, x, y, r, ux, uy, t, now) {
  S.rings ||= [];
  if (!S.lastRing || t - S.lastRing > 110) { S.lastRing = t; S.rings.push({ x: x + ux * r * 0.3, y: y + uy * r * 0.3, t: now, r }); }
  const rot = Math.atan2(uy, ux) + Math.PI / 2;
  S.rings = S.rings.filter((g) => now - g.t < 450);
  for (const g of S.rings) {
    const q = (now - g.t) / 450;
    wobblyRing(ctx, g.x, g.y, g.r * (1.1 + 0.6 * q), 0.35, rot, 1 - q, Math.max(2, g.r * 0.06) * (1 - q * 0.6), Math.floor(g.t), C.ring);
  }
}

// 飛行時：背景的速度線
function speedLines(ctx, x, y, r, ux, uy, step, h) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,220,250,0.7)'; ctx.lineCap = 'round';
  const nx = -uy, ny = ux;
  for (let i = 0; i < 10; i++) {
    const off = (rnd(step * 1.1 + i) - 0.5) * r * 4, s = r * (1 + rnd(step + i * 2) * 3), len = h * (0.1 + 0.2 * rnd(step * 2 + i));
    const bx = x + nx * off - ux * s, by = y + ny * off - uy * s;
    ctx.lineWidth = 1 + 2 * rnd(i + step);
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - ux * len, by - uy * len); ctx.stroke();
  }
  ctx.restore();
}

// 飛行時：尾巴灑出紅色短線火花
function trailSparks(ctx, S, x, y, r, ux, uy, dt, h) {
  S.tb ||= [];
  for (let i = 0; i < 3; i++) {
    const a = Math.atan2(-uy, -ux) + (Math.random() - 0.5) * 1.6, v = h * (0.3 + Math.random() * 0.5);
    S.tb.push({ x: x - ux * r * 0.8 + (Math.random() - 0.5) * r, y: y - uy * r * 0.8 + (Math.random() - 0.5) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 });
  }
  sparks(ctx, S.tb, dt, 1, h);
}

// 碎片／火花（紅色短線，教學第 6 層）
function burstBits(x, y, r, n, speed) {
  return Array.from({ length: n }, () => {
    const a = Math.random() * TAU, v = (speed ?? r * 3) * (0.3 + Math.random() * 0.8);
    return { x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.8 };
  });
}
function sparks(ctx, list, dt, alpha, h) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.lineCap = 'round';
  let k = 0;
  for (const s of list) {
    s.life -= dt; if (s.life <= 0) continue;
    s.vx *= 1 - dt * 1.5; s.vy *= 1 - dt * 1.5;
    s.x += s.vx * dt; s.y += s.vy * dt;
    list[k++] = s;
    const sp = Math.hypot(s.vx, s.vy) || 1, l = Math.min(h * 0.05, sp * 0.04) + 2;
    ctx.strokeStyle = s.life > 0.3 ? C.spark : C.spike;
    ctx.globalAlpha = alpha * Math.min(1, s.life * 3);
    ctx.lineWidth = Math.max(2, h * 0.006);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - (s.vx / sp) * l, s.y - (s.vy / sp) * l); ctx.stroke();
  }
  list.length = k;
  ctx.restore();
}

// 青色四芒星閃光（教學最後合體圖左下那顆）
function star(ctx, x, y, r, color, a) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU - Math.PI / 2, rr = i % 2 ? r * 0.18 : r; ctx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU - Math.PI / 2, rr = i % 2 ? r * 0.08 : r * 0.45; ctx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// 集氣：周圍的能量被吸進球裡（粉紅色細線往球心衝）
function inflow(ctx, S, dt, p, r, h) {
  S.parts ||= [];
  S.acc = (S.acc || 0) + (20 + 120 * p) * dt;
  while (S.acc >= 1 && S.parts.length < 180) {
    S.acc -= 1;
    const a = Math.random() * TAU, d = r * (1.8 + Math.random() * 1.5) + h * 0.12;
    S.parts.push({ a, d, v: d * (0.6 + Math.random() * 0.6), s: 1 + Math.random() * 2.5 });
  }
  ctx.save(); ctx.lineCap = 'round';
  const keep = [];
  for (const q of S.parts) {
    const d0 = q.d; q.v *= 1 + dt * 2.5; q.d -= q.v * dt;
    if (q.d <= r * 1.05) continue;
    keep.push(q);
    ctx.strokeStyle = q.s > 2.5 ? C.spike : C.spike2;
    ctx.lineWidth = q.s;
    ctx.beginPath(); ctx.moveTo(S.x + Math.cos(q.a) * d0, S.y + Math.sin(q.a) * d0); ctx.lineTo(S.x + Math.cos(q.a) * q.d, S.y + Math.sin(q.a) * q.d); ctx.stroke();
  }
  S.parts = keep;
  ctx.restore();
}

// 集氣：畫面下方的碎石慢慢往上飄（平塗深色多邊形＋亮邊）
function rocks(ctx, w, h, S, dt, p, step, alpha = 1) {
  S.rocks ||= [];
  S.racc = (S.racc || 0) + 3 * p * dt;
  while (S.racc >= 1 && S.rocks.length < 18) {
    S.racc -= 1;
    S.rocks.push({ x: Math.random() * w, y: h * (1.02 + Math.random() * 0.05), s: h * (0.008 + Math.random() * 0.02), v: h * (0.04 + Math.random() * 0.08), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2, seed: Math.random() * 100 });
  }
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalAlpha = alpha;
  S.rocks = S.rocks.filter((k) => k.y > -k.s * 2);
  for (const k of S.rocks) {
    k.y -= k.v * dt; k.rot += k.vr * dt;
    k.x += Math.sin(k.y * 0.02 + k.seed) * 0.3; // 輕輕晃
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = k.rot + (i / 6) * TAU, rr = k.s * (0.7 + 0.5 * rnd(k.seed + i)); ctx.lineTo(k.x + Math.cos(a) * rr, k.y + Math.sin(a) * rr); }
    ctx.closePath();
    ctx.fillStyle = '#3a2a3a'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,120,220,0.8)'; ctx.lineWidth = 1.2; ctx.stroke(); // 被球照到的亮邊
  }
  ctx.restore();
}
