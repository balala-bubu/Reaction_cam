// 效果：三檔（持續型，continuous: true）。觸發器見 detectors/thumb-blow.js
// 0.9.2：拳頭用「局部鼓起變形」（整塊畫面以拳頭為中心撐大，越吹越大）。之前剪手／掃描貼圖都會斷、像貼紙。
//   charge  吹氣：臉頰鼓起來，拳頭（和周圍）隨著吹氣一路鼓大（blowMs 到 scale），一抖一抖像在灌氣。
//   fire    拇指離開嘴巴：維持吹到的大小（輕彈一下），跟著手移動；
//           0.9.12：拳頭往鏡頭打（0.35 秒內拳頭變大 ≥ punchGrow 倍）→ 漫畫風「打到螢幕」：反白衝擊格、集中線、爆炸星芒、螢幕裂痕、ドン!!、震動。
//           時間到、手張開、手離開畫面超過 0.7 秒 → 「噗嘶」縮回原本大小，噴出蒸氣。
//   cancel  吹不夠久就放掉：臉頰和手消下去。
// 0.9.12：鼓起會避開臉（往臉那個方向的鼓起範圍縮小），臉不會被撐歪；煙改成漫畫風「噴出來的蒸氣」。
// 位置：assets.live.ball（手）、assets.live.cheeks（臉頰），座標乘畫面高度＝像素。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const INK = '#15171b';

export default {
  name: 'gearThird',
  continuous: true,
  description: '三檔：吹氣時臉頰鼓起來、手慢慢脹大；拇指離開嘴巴 → 拳頭維持巨大、跟著手移動，往鏡頭打會「打到螢幕」爆炸；時間到或手張開就噴蒸氣縮回',
  params: {
    blowMs: '吹氣多久手臂脹到最大，預設 4000（吹越久越大；拇指離開後維持當下的大小）',
    bigMs: '拇指離開後維持多久（含縮回），預設 9000',
    scale: '手臂最大放大幾倍，預設 4.5',
    cancelMs: '沒吹夠就放掉時，臉頰消下去要多久，預設 400',
    punchGrow: '拳頭 0.35 秒內變大幾倍算「往鏡頭打」，預設 1.3',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    if (phase === 'cancel') return o.cancelMs ?? 400;
    return o.bigMs ?? 9000;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    S.scene = assets.scene; S.now = now;
    const phase = assets.phase || 'charge';
    const live = assets.live || {};
    if (!S.snap || S.snap.width !== w || S.snap.height !== h) { S.snap = new OffscreenCanvas(w, h); S.sctx = S.snap.getContext('2d'); }
    S.sctx.drawImage(ctx.canvas, 0, 0);

    // 拳頭位置：平滑跟著手；另外記原始大小（判斷往鏡頭打）
    const b = live.ball;
    if (b) {
      const k = 1 - Math.exp(-dt * 18);
      const tgt = { x: b.x * h, y: b.y * h, r: b.r * h, wx: b.wx * h, wy: b.wy * h, ax: b.ax, ay: b.ay };
      if (!S.f) S.f = tgt;
      else for (const key of Object.keys(tgt)) S.f[key] += (tgt[key] - S.f[key]) * k;
      const bt = b.t ?? now;
      if (bt !== S.seen) { (S.hist ||= []).push({ t: bt, r: b.r * h, x: b.x * h, y: b.y * h }); while (S.hist.length && bt - S.hist[0].t > 400) S.hist.shift(); }
      S.seen = bt;
      S.open = !!(b.open > 0.7);
    }
    if (live.cheeks) {
      S.cheeks = live.cheeks.map((c) => ({ x: c.x * h, y: c.y * h, r: c.r * h }));
      const [c0, c1] = S.cheeks;
      if (c0 && c1) S.face = { x: (c0.x + c1.x) / 2, y: (c0.y + c1.y) / 2 - Math.hypot(c1.x - c0.x, c1.y - c0.y) * 0.15, r: Math.hypot(c1.x - c0.x, c1.y - c0.y) * 0.85, t: now };
    }

    if (phase === 'charge') {
      const p = easeOut(t / (o.blowMs ?? 4000));
      S.p = smooth(t / 1200);
      const wob = 1 + 0.04 * Math.sin(now / 70) * S.p;
      for (const c of S.cheeks || []) bulge(ctx, S, c.x, c.y, c.r, 1 + 0.45 * S.p * wob);
      S.hm = 1 + ((o.scale ?? 4.5) - 1) * p;
      drawHand(ctx, S, S.hm * (1 + 0.03 * Math.sin(now / 60) * (1 - p)));
      // 灌氣中：拳頭邊緣一絲一絲冒蒸氣（越吹越多）
      emitRate(S, dt, 2 + 5 * p, S.hm, { size: 0.5 });
      drawSteam(ctx, S, dt, h);
      return;
    }

    if (phase === 'cancel') {
      const q = 1 - smooth(t / (o.cancelMs ?? 400));
      for (const c of S.cheeks || []) bulge(ctx, S, c.x, c.y, c.r, 1 + 0.45 * (S.p ?? 0) * q);
      drawHand(ctx, S, 1 + ((S.hm ?? 1) - 1) * q);
      drawSteam(ctx, S, dt, h);
      return;
    }

    // fire
    const dur = o.bigMs ?? 9000;
    const lost = now - (S.seen ?? now) > 700;
    if (S.deflate == null && (t > dur - 1400 || (t > 1500 && (S.open || lost)))) S.deflate = t;
    const shrink = S.deflate == null ? 1 : 1 - smooth((t - S.deflate) / 600);
    const wobble = 1 + 0.04 * Math.exp(-t / 150) * Math.sin(t / 40) + 0.012 * Math.sin(t / 160);
    // 打到螢幕那一下拳頭再頂大一點
    const hitPop = S.hit ? 0.25 * Math.exp(-(t - S.hit.t) / 120) : 0;
    const m = 1 + ((S.hm ?? 1) * (wobble + hitPop) - 1) * shrink;
    const cq = 1 - smooth(t / 300);
    if (cq > 0) for (const c of S.cheeks || []) bulge(ctx, S, c.x, c.y, c.r, 1 + 0.45 * (S.p ?? 1) * cq);
    if (!S.f) { drawSteam(ctx, S, dt, h); return; }
    if (m > 1.003) drawHand(ctx, S, m);
    const big = Math.max(1, m);

    // 往鏡頭打：0.35 秒內拳頭（偵測到的原始大小）變大 ≥ punchGrow 倍
    if (S.deflate == null && t > 300 && (!S.hit || t - S.hit.t > 1200) && S.hist?.length > 1) {
      const H = S.hist, cur = H[H.length - 1];
      let mn = cur.r;
      for (const e of H) if (cur.t - e.t <= 350) mn = Math.min(mn, e.r);
      if (cur.r >= mn * (o.punchGrow ?? 1.3) && cur.r - mn > h * 0.025) {
        S.hit = makeHit(S, t, w, h, big);
        assets.sfx?.('soundPunch', 'boom');
        emit(S, 10, big, { size: 0.8, all: true, life: 1.1 });
      }
    }

    // 放開拇指那一下：噴一圈蒸氣＋速度線；變大期間偶爾噴；縮回時「噗嘶」大量往上噴
    if (!S.burst) { S.burst = true; emit(S, 12, big, { size: 0.8, all: true }); }
    if (t < 380) speedLines(ctx, S, big, t / 380);
    if (S.deflate == null) emitRate(S, dt, 6, big, { size: 0.6 });
    else {
      if (!S.deflateBurst) { S.deflateBurst = true; emit(S, 12, Math.max(1.5, S.hm ?? 1), { size: 0.8, up: 1.5, life: 1.0 }); }
      if (t - S.deflate < 400) emitRate(S, dt, 14, big, { size: 0.65, up: 1.6, life: 0.85 });
    }
    drawSteam(ctx, S, dt, h);
    if (S.hit) drawHit(ctx, S, w, h, t - S.hit.t);
  },
};

// ── 漫畫風蒸氣（0.9.12）──────────────────────────────────────
// 像魯夫身上冒的蒸氣：從拳頭（放大後）整圈表面冒出一小縷一小縷（多半在上半圈），往上飄；
// 飄到一半就斷成 2～3 小團、各自往上散開、縮小消失——不會連成一整條（使用者：整條往上飄像生火）。
// 畫法：先描灰黑外框、再塗淺灰、再往左上偏一點塗白 → 只剩外框線。不用透明度。
const MAX_JETS = 60, SEG = 9, PIECES = 3;
function emit(S, n, m, opt = {}) {
  const F = S.f; if (!F) return;
  const list = S.jets || (S.jets = []);
  const er = F.r * Math.max(1, m) * (0.55 + Math.random() * 0.4);
  for (let k = 0; k < n; k++) {
    // 冒出來的位置：整圈表面，偏上半圈；all＝整圈平均
    const a = opt.all ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
    const ca = Math.cos(a), sa = Math.sin(a);
    const rr = F.r * Math.max(1, m) * (0.6 + Math.random() * 0.4);
    const sz = F.r * (opt.size ?? 0.8) * Math.min(1.5, 0.6 + 0.25 * m) * (0.6 + Math.random() * 0.6);
    // 方向：大致往上，帶一點往外
    let dx = ca * 0.45 + (Math.random() - 0.5) * 0.3, dy = -1 + sa * 0.25 * (opt.all ? 2 : 1);
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    list.push({
      ox: F.x + ca * rr, oy: F.y + sa * rr, dx, dy,
      len: sz * (0.7 + Math.random() * 0.5), w: sz * 0.2, rise: sz * (1.2 + Math.random() * 0.8) * (opt.up ?? 1),
      sway: (Math.random() - 0.5) * sz * 0.6, age: 0, life: (opt.life ?? 1.1) * (0.75 + Math.random() * 0.5), seed: Math.random() * 100,
    });
  }
  if (list.length > MAX_JETS) list.splice(0, list.length - MAX_JETS);
}
function emitRate(S, dt, perSec, m, opt) {
  S.acc = (S.acc || 0) + perSec * dt;
  const n = Math.floor(S.acc);
  if (n > 0) { S.acc -= n; emit(S, n, m, opt); }
}
function jetCircles(j) {
  const q = j.age / j.life;
  const grow = easeOut(q / 0.3);                       // 冒出來：很快伸長
  const brk = smooth((q - 0.3) / 0.4);                  // 0.3 之後開始斷開
  const lift = j.rise * easeOut(q);                     // 整縷往上飄
  const out = [];
  for (let i = 0; i <= SEG; i++) {
    const s = (i / SEG) * grow;
    const k = Math.min(PIECES - 1, Math.floor((i / (SEG + 1)) * PIECES)); // 第幾小團（0＝根部）
    // 斷開：越前面的那團飄越快，團和團之間拉開、往兩邊歪
    const sep = brk * j.len * 0.45 * k;
    const side = Math.sin(j.seed + k * 2.1) * brk * j.w * 2.2;
    // 每一團自己縮掉：根部那團最先消失
    const die = 1 - smooth((q - (0.45 + 0.15 * k)) / 0.3);
    const lump = (i % 2 ? 0.85 : 1.1) * (1 + 0.12 * Math.sin(j.seed + i * 1.7));
    const r = j.w * (0.8 + 1.6 * s) * lump * die * (0.5 + 0.5 * grow) * (1 + 0.5 * brk);
    const px = j.ox + j.dx * (j.len * s + sep) - j.dy * side + j.sway * q * q;
    const py = j.oy + j.dy * (j.len * s + sep) + j.dx * side - lift;
    out.push([px, py, r]);
  }
  return out;
}
function drawSteam(ctx, S, dt, h) {
  const list = S.jets; if (!list || !list.length) return;
  for (const j of list) j.age += dt;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].age >= list[i].life) list.splice(i, 1);
  ctx.save();
  for (const j of list) {
    const pts = jetCircles(j).filter((c) => c[2] > 0.8);
    if (!pts.length) continue;
    const big = Math.max(...pts.map((c) => c[2]));
    const lw = Math.max(1.2, Math.min(h * 0.006, big * 0.1));
    ctx.fillStyle = '#4a515c';
    ctx.beginPath(); for (const [x, y, r] of pts) { ctx.moveTo(x + r + lw, y); ctx.arc(x, y, r + lw, 0, Math.PI * 2); } ctx.fill();
    ctx.fillStyle = '#c6ccd5';
    ctx.beginPath(); for (const [x, y, r] of pts) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); } ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); for (const [x, y, r] of pts) { const rr = r * 0.8, ox = -r * 0.13, oy = -r * 0.15; ctx.moveTo(x + ox + rr, y + oy); ctx.arc(x + ox, y + oy, rr, 0, Math.PI * 2); } ctx.fill();
  }
  ctx.restore();
}
// 放開拇指那一下：從拳頭往外射的速度線（白色尖刺＋深色外框）
function speedLines(ctx, S, m, q) {
  const F = S.f; if (!F) return;
  if (!S.lines) S.lines = Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.3, len: 0.7 + Math.random() * 0.8, w: 0.6 + Math.random() * 0.6 }));
  const er = F.r * m * 0.95;
  ctx.save();
  ctx.lineJoin = 'round';
  for (const L of S.lines) {
    const c = Math.cos(L.a), s = Math.sin(L.a);
    const r0 = er * (1.05 + 0.9 * easeOut(q)), r1 = r0 + F.r * L.len * (1.2 - q);
    const wd = F.r * 0.09 * L.w * (1 - q);
    if (wd < 0.5) continue;
    const x0 = F.x + c * r0, y0 = F.y + s * r0, x1 = F.x + c * r1, y1 = F.y + s * r1;
    ctx.beginPath();
    ctx.moveTo(x0 - s * wd, y0 + c * wd); ctx.lineTo(x1, y1); ctx.lineTo(x0 + s * wd, y0 - c * wd); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, wd * 0.5);
    ctx.stroke(); ctx.fill();
  }
  ctx.restore();
}

// ── 打到螢幕（0.9.12）──────────────────────────────────────
// 0～90ms 反白黑白衝擊格 → 白閃；集中線（從畫面四周指向拳頭）；鋸齒爆炸星芒（黑框白底、中間黃）；衝擊波圈；
// 螢幕玻璃裂痕（停留到效果結束前慢慢淡掉）；「ドン!!」字；畫面震動。
function makeHit(S, t, w, h, m) {
  const F = S.f, R = Math.min(h * 0.45, F.r * m * 1.1);
  const rnd = Math.random;
  const spikes = Array.from({ length: 18 }, (_, i) => ({ a: (i / 18) * Math.PI * 2 + (rnd() - 0.5) * 0.15, k: 0.75 + rnd() * 0.6 }));
  const rays = Array.from({ length: 70 }, () => ({ a: rnd() * Math.PI * 2, w: 0.004 + rnd() * 0.012, in: 0.35 + rnd() * 0.35 }));
  // 裂痕：從中心往外的折線 ＋ 幾圈連接的環
  const cracks = [];
  const nC = 11;
  for (let i = 0; i < nC; i++) {
    const a = (i / nC) * Math.PI * 2 + (rnd() - 0.5) * 0.4, L = R * (1.1 + rnd() * 1.3);
    const pts = [[0, 0]]; let x = 0, y = 0, aa = a;
    for (let s = 1; s <= 6; s++) { aa += (rnd() - 0.5) * 0.5; const d = (L / 6) * (0.7 + rnd() * 0.6); x += Math.cos(aa) * d; y += Math.sin(aa) * d; pts.push([x, y]); }
    cracks.push(pts);
  }
  const rings = [0.35, 0.65].map((f) => cracks.map((c) => c[Math.max(1, Math.round(f * 6))]));
  return { t, x: F.x, y: F.y, R, spikes, rays, cracks, rings, rot: (rnd() - 0.5) * 0.3 };
}
function drawHit(ctx, S, w, h, e) {
  const H = S.hit; if (e < 0 || e > 2600) return;
  const { x, y, R } = H;
  ctx.save();
  // 裂痕（玻璃）
  const ca = e < 1800 ? 1 : 1 - (e - 1800) / 800;
  if (ca > 0) {
    ctx.globalAlpha = ca; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const draw = (lw, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      for (const c of H.cracks) { ctx.moveTo(x + c[0][0], y + c[0][1]); for (const p of c) ctx.lineTo(x + p[0], y + p[1]); }
      for (const ring of H.rings) { ctx.moveTo(x + ring[0][0], y + ring[0][1]); for (const p of ring) ctx.lineTo(x + p[0], y + p[1]); ctx.closePath(); }
      ctx.stroke();
    };
    draw(Math.max(3, h * 0.006), 'rgba(255,255,255,0.9)');
    draw(Math.max(1.2, h * 0.0025), INK);
    ctx.globalAlpha = 1;
  }
  // 集中線
  if (e < 750) {
    const a = e < 450 ? 1 : 1 - (e - 450) / 300;
    const far = Math.hypot(w, h);
    ctx.globalAlpha = a; ctx.fillStyle = INK;
    ctx.beginPath();
    for (const r of H.rays) {
      const c = Math.cos(r.a), s = Math.sin(r.a), r0 = R * (1.2 + r.in), half = far * r.w;
      ctx.moveTo(x + c * r0, y + s * r0);
      ctx.lineTo(x + c * far - s * half, y + s * far + c * half);
      ctx.lineTo(x + c * far + s * half, y + s * far - c * half);
      ctx.closePath();
    }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  // 衝擊波圈
  if (e < 500) {
    const q = e / 500, rr = R * (0.8 + 2.2 * easeOut(q));
    ctx.lineWidth = Math.max(2, h * 0.02 * (1 - q)); ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1, h * 0.004 * (1 - q)); ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.arc(x, y, rr + h * 0.01 * (1 - q), 0, Math.PI * 2); ctx.stroke();
  }
  // 爆炸星芒：彈出來 → 停一下 → 縮小碎掉
  if (e < 700) {
    const g = e < 110 ? easeOut(e / 110) * 1.1 : e < 450 ? 1.1 - 0.1 * (e - 110) / 340 : 1 - smooth((e - 450) / 250);
    const star = (scale) => {
      ctx.beginPath();
      H.spikes.forEach((sp, i) => {
        const a0 = sp.a + H.rot, a1 = a0 + Math.PI / H.spikes.length;
        const ro = R * sp.k * scale * g, ri = R * 0.55 * scale * g;
        if (i === 0) ctx.moveTo(x + Math.cos(a0) * ro, y + Math.sin(a0) * ro); else ctx.lineTo(x + Math.cos(a0) * ro, y + Math.sin(a0) * ro);
        ctx.lineTo(x + Math.cos(a1) * ri, y + Math.sin(a1) * ri);
      });
      ctx.closePath();
    };
    ctx.lineJoin = 'miter';
    star(1); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = Math.max(2, h * 0.007); ctx.strokeStyle = INK; ctx.stroke();
    star(0.62); ctx.fillStyle = '#ffd93b'; ctx.fill();
    star(0.32); ctx.fillStyle = '#fffbe6'; ctx.fill();
  }
  // ドン!!
  if (e > 60 && e < 1500) {
    const q = (e - 60) / 1440;
    const pop = q < 0.08 ? 0.6 + 0.6 * easeOut(q / 0.08) : 1.2 - 0.2 * smooth((q - 0.08) / 0.2);
    const fade = q > 0.8 ? 1 - (q - 0.8) / 0.2 : 1;
    const size = Math.max(24, h * 0.16) * pop;
    // 字放在拳頭上方偏旁邊，不要擋住拳頭
    const tx = Math.min(w - size * 1.6, Math.max(size * 1.6, x + (x < w / 2 ? R * 1.2 : -R * 1.2)));
    const ty = Math.max(size, y - R * 1.1);
    ctx.globalAlpha = fade;
    ctx.translate(tx, ty); ctx.rotate(-0.12);
    ctx.font = `900 ${size}px "Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic","Microsoft JhengHei",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.22; ctx.strokeStyle = '#fff'; ctx.strokeText('ドン!!', 0, 0);
    ctx.fillStyle = INK; ctx.fillText('ドン!!', 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // 衝擊格（反白黑白）＋白閃
  if (e < 90) {
    ctx.save(); ctx.filter = 'grayscale(1) contrast(2.6) invert(1)'; ctx.drawImage(ctx.canvas, 0, 0); ctx.restore();
  } else if (e < 200) {
    ctx.save(); ctx.globalAlpha = 0.85 * (1 - (e - 90) / 110); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.restore();
  }
  if (e < 550) shake(ctx, w, h, S, h * 0.04 * (1 - e / 550));
}
// 畫面震動（同 kamehameha.js）
function shake(ctx, w, h, S, amp) {
  if (amp < 0.5) return;
  if (!S.buf || S.buf.width !== w || S.buf.height !== h) { S.buf = new OffscreenCanvas(w, h); S.bctx = S.buf.getContext('2d'); }
  S.bctx.globalCompositeOperation = 'copy';
  S.bctx.drawImage(ctx.canvas, 0, 0);
  const dx = (Math.random() * 2 - 1) * amp, dy = (Math.random() * 2 - 1) * amp;
  const z = 1 + (2 * amp) / Math.min(w, h);
  ctx.drawImage(S.buf, dx - (w * (z - 1)) / 2, dy - (h * (z - 1)) / 2, w * z, h * z);
}

// 把手（和前臂）從原始畫面剪下來、放大 m 倍貼回去。
// 手：21 個點的凸包外擴（有人像遮罩 0.35、沒有 0.2 拳頭半徑）∩ 人像遮罩（0.8.2：不再用模糊羽化，邊緣才不會霧霧的）；以「手腕往拳頭中心 40%」為中心放大，手腕那端接回前臂。
// 手臂：手腕往手臂方向到畫面邊緣，分段放大（越靠近手越粗）。
function drawHand(ctx, S, m) {
  // 0.9.2：改回「整塊畫面鼓起」（使用者選的）。剪手／貼掃描圖在真人上都會斷、像貼紙；
  // 鼓起用的是畫面本身，拳頭和手臂跟周圍連在一起，不會斷。
  const F = S.f;
  if (!F || m < 1.003) return;
  const h = S.snap.height;
  // 鼓起範圍：拳頭越大範圍越大；中心稍微往手腕偏，手臂那段也一起被撐粗
  const R = Math.min(h * 0.9, F.r * (1.4 + 1.1 * (m - 1)));
  const cx = F.x + (F.wx - F.x) * 0.25, cy = F.y + (F.wy - F.y) * 0.25;
  // 0.9.12：避開臉（1 秒內看過的臉；拳頭本身擋在臉前面時不避）
  const face = S.face && S.now - S.face.t < 1000 ? S.face : null;
  bulge(ctx, S, cx, cy, R, m, face);
}

// 用 shapeFn 在暫存畫布畫出遮罩（白色、羽化），剪下原始畫面那一塊，以 (cx,cy) 為中心放大 m 倍畫回 ctx。
// 從手上取膚色（手腕、四個指根、手掌中間附近各取 5×5 的中位數色度），跨幀平滑
// 找手臂：把畫面縮成 160 寬，從手腕往 32 個方向走，看「膚色」連續延伸多遠（容許斷 1 格），
// 最遠的那個方向＝手臂（不往拳頭那邊找；稍微偏好往下）。每 120ms 找一次，方向平滑。
// 局部鼓起：以 (cx,cy) 為中心、半徑 R 內的畫面往外撐，中心放大 m 倍，邊緣剛好接回原畫面（不會斷）。
// 做法（0.9.2）：極座標網格（NR 圈 × NA 等份），每個三角形用仿射變換把原畫面對應的三角形貼上去——
// 整塊連續、沒有重影（舊的「好幾層圓形貼片」做法邊緣會霧、有一圈一圈的重影）。
// 對應關係：r_來源 = r × (1/m + (1−1/m)(r/R)^4)：中心放大 m 倍，越靠近邊緣越接近原本。
const NR = 8, NA = 24;
function bulge(ctx, S, cx, cy, R, m, avoid) {
  if (!(R > 2) || !(m > 1.005)) return;
  const inv = 1 / m;
  // 每個方向自己的鼓起範圍：往臉那邊碰到臉就停（最少留 0.5 R），左右平滑一下，臉才不會被撐歪
  const RA = new Array(NA).fill(R);
  if (avoid && Math.hypot(cx - avoid.x, cy - avoid.y) > avoid.r * 0.9) {
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      const fx = avoid.x - cx, fy = avoid.y - cy, bb = dx * fx + dy * fy, cc = fx * fx + fy * fy - avoid.r * avoid.r;
      const disc = bb * bb - cc;
      if (disc > 0 && bb > 0) { const hit = bb - Math.sqrt(disc); if (hit > 0) RA[j] = Math.max(R * 0.5, Math.min(R, hit)); }
    }
    for (let pass = 0; pass < 2; pass++) { const c = RA.slice(); for (let j = 0; j < NA; j++) RA[j] = Math.min(c[j], (c[(j + NA - 1) % NA] + 2 * c[j] + c[(j + 1) % NA]) / 4); }
  }
  const src = (rd, Rj) => { const u = rd / Rj; return rd * (inv + (1 - inv) * u * u * u * u); };
  // 頂點：dst、src（第 0 圈是中心點）
  const D = [], Sv = [];
  for (let i = 0; i <= NR; i++) {
    const rowD = [], rowS = [];
    for (let j = 0; j < NA; j++) {
      const rd = (RA[j] * i) / NR, rs = src(rd, RA[j]);
      const a = (j / NA) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      rowD.push([cx + c * rd, cy + s * rd]); rowS.push([cx + c * rs, cy + s * rs]);
    }
    D.push(rowD); Sv.push(rowS);
  }
  const snap = S.snap;
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const j2 = (j + 1) % NA;
    if (i === 0) tri(ctx, snap, Sv[0][0], Sv[1][j], Sv[1][j2], D[0][0], D[1][j], D[1][j2], cx, cy);
    else {
      tri(ctx, snap, Sv[i][j], Sv[i + 1][j], Sv[i + 1][j2], D[i][j], D[i + 1][j], D[i + 1][j2], cx, cy);
      tri(ctx, snap, Sv[i][j], Sv[i + 1][j2], Sv[i][j2], D[i][j], D[i + 1][j2], D[i][j2], cx, cy);
    }
  }
}

// 把來源三角形 (s0,s1,s2) 仿射貼到目標三角形 (d0,d1,d2)；目標往外擴 0.7 像素，避免三角形之間露出細縫
function tri(ctx, img, s0, s1, s2, d0, d1, d2) {
  const gx = (d0[0] + d1[0] + d2[0]) / 3, gy = (d0[1] + d1[1] + d2[1]) / 3;
  const ex = (p) => { const dx = p[0] - gx, dy = p[1] - gy, l = Math.hypot(dx, dy) || 1; return [p[0] + (dx / l) * 0.7, p[1] + (dy / l) * 0.7]; };
  const e0 = ex(d0), e1 = ex(d1), e2 = ex(d2);
  // 仿射：來源 → 目標
  const x0 = s0[0], y0 = s0[1], x1 = s1[0], y1 = s1[1], x2 = s2[0], y2 = s2[1];
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(det) < 1e-6) return;
  const a = ((d1[0] - d0[0]) * (y2 - y0) - (d2[0] - d0[0]) * (y1 - y0)) / det;
  const c = ((d2[0] - d0[0]) * (x1 - x0) - (d1[0] - d0[0]) * (x2 - x0)) / det;
  const b = ((d1[1] - d0[1]) * (y2 - y0) - (d2[1] - d0[1]) * (y1 - y0)) / det;
  const d = ((d2[1] - d0[1]) * (x1 - x0) - (d1[1] - d0[1]) * (x2 - x0)) / det;
  const e = d0[0] - a * x0 - c * y0, f = d0[1] - b * x0 - d * y0;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.closePath(); ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  // 只取來源三角形的外框（多 2 像素），比整張圖快
  const sx = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 2)), sy = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 2));
  const sw = Math.min(img.width, Math.ceil(Math.max(x0, x1, x2) + 2)) - sx, sh = Math.min(img.height, Math.ceil(Math.max(y0, y1, y2) + 2)) - sy;
  if (sw > 0 && sh > 0) ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}
