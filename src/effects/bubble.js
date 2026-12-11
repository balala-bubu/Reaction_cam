// 效果：吹泡泡（持續型 continuous、可疊加 stackable）。觸發器見 detectors/ok-bubble.js
// charge（比著 OK、或還有泡泡在飄）：
//   圈圈裡一層泡泡膜（彩虹干涉色慢慢流動、邊緣亮、中間幾乎透明）；吹氣時膜往外（離開嘴巴的方向）鼓成泡泡，越吹越大、邊緣抖動。
//   live.release 的 id 換了 → 泡泡從圈圈脫落：先帶著吹出去的方向往外飄，再慢慢往上浮、左右飄，形狀晃動漸漸穩定；
//   飄出畫面就沒了，lifeMs 到了就淡掉。
//   戳破：任何一隻手的拇指／食指／中指尖從外面「進到」泡泡裡（剛放出去時手指本來就在裡面的不算，要先離開）→
//   泡泡瞬間破掉，膜碎成小水珠往外噴、受重力落下，播「啵」（設定 sound，內建 bubblePop）。
// 物理（單位：畫面高 h）：浮力讓泡泡往上 0.06h/秒（大泡泡慢一點）、阻力 1.2/秒、左右飄 ±0.05h/秒（各自不同相位）。
// 畫法全部用 source-over／screen 疊在畫面上（不用 destination-*，不會擦掉攝影機畫面）。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const MAX = 10;
const HUES = [300, 40, 185, 265, 130, 330];

export default {
  name: 'bubble',
  continuous: true,
  stackable: true,
  description: '吹泡泡：比 OK 圈圈裡出現泡泡膜，靠近嘴巴吹氣泡泡越吹越大，嘴巴離開或圈圈合起來泡泡就飄走；手指戳到會破掉',
  params: {
    minR: '最小的泡泡半徑（畫面高的幾倍），預設 0.05',
    maxR: '吹到最久時的泡泡半徑（畫面高的幾倍），預設 0.17',
    lifeMs: '泡泡最多飄多久（毫秒），預設 9000（要跟觸發器的 lifeMs 一樣）',
    rise: '往上浮的速度（每秒幾個畫面高），預設 0.06',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return 700; // cancel／fire：剩下的膜、水珠淡掉
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = S.lastNow == null ? 0 : Math.min(0.1, (now - S.lastNow) / 1000);
    S.lastNow = now;
    S.bubbles ||= []; S.drops ||= [];
    const live = assets.live || {};
    const phase = assets.phase || 'charge';
    const minR = (o.minR ?? 0.05) * h, maxR = (o.maxR ?? 0.17) * h, lifeMs = o.lifeMs ?? 9000, rise = (o.rise ?? 0.06) * h;
    const endFade = phase === 'charge' ? 1 : clamp01(1 - t / 600);

    // 圈圈上的膜（平滑一點跟著手，免得抖）
    const ring = phase === 'charge' ? live.ring : null;
    if (ring) {
      const target = { x: ring.x * h, y: ring.y * h, r: ring.r * h, dx: ring.dx, dy: ring.dy, size: ring.size, blowing: ring.blowing };
      const F = S.film;
      if (!F || Math.hypot(F.x - target.x, F.y - target.y) > h * 0.25) S.film = { ...target, R: target.r * 0.95, a: 0 };
      else {
        const k = 1 - Math.exp(-dt * 18);
        F.x += (target.x - F.x) * k; F.y += (target.y - F.y) * k; F.r += (target.r - F.r) * k;
        F.dx += (target.dx - F.dx) * k; F.dy += (target.dy - F.dy) * k;
        F.size = target.size; F.blowing = target.blowing;
      }
      S.filmSeen = now;
    }
    const F = S.film;
    if (F) {
      const gone = now - (S.filmSeen || 0) > 120 || !ring;
      F.a += ((gone ? 0 : 1) - F.a) * (1 - Math.exp(-dt * (gone ? 14 : 8)));
      const ringR = F.r * 0.95;
      const targetR = F.size > 0 ? Math.max(ringR, minR + F.size * (maxR - minR)) : ringR;
      F.R += (targetR - F.R) * (1 - Math.exp(-dt * 6));
      if (F.a < 0.02 && gone) S.film = null;
      else {
        // 鼓出去：泡泡圓心沿著離開嘴巴的方向往外推，靠嘴那一邊還黏在圈圈上
        const off = Math.max(0, F.R - ringR);
        const cx = F.x + F.dx * off, cy = F.y + F.dy * off;
        const wob = 0.025 + (F.blowing ? 0.035 : 0);
        drawBubble(ctx, cx, cy, F.R, now / 1000, F.a * endFade * (F.size > 0 ? 1 : 0.85), wob, 0.7);
      }
    }

    // 新放出去的泡泡
    const rel = live.release;
    if (rel && rel.id !== S.lastRel && phase === 'charge') {
      S.lastRel = rel.id;
      const ringR = rel.r * h * 0.95;
      const R = Math.max(ringR, minR + rel.size * (maxR - minR), minR * 0.8);
      const off = Math.max(0, R - ringR);
      const x = (F ? F.x : rel.x * h) + rel.dx * off, y = (F ? F.y : rel.y * h) + rel.dy * off;
      const sp = h * (0.08 + 0.05 * rel.size); // 帶一點吹出去的方向，主要還是往上浮
      S.bubbles.push({ x, y, R, vx: rel.dx * sp, vy: Math.min(rel.dy * sp, 0) - h * 0.03, born: now, seed: Math.random() * 10, wob: 0.09, clear: false });
      if (S.bubbles.length > MAX) S.bubbles.shift();
      if (F) { F.R = F.r * 0.95; F.size = 0; F.a = 0.15; } // 圈圈裡留下新的一層薄膜
    }

    // 泡泡飄、戳破
    const tips = (live.tips || []).map((p) => [p[0] * h, p[1] * h]);
    const keep = [];
    for (const b of S.bubbles) {
      const age = now - b.born;
      const big = clamp01((b.R - minR) / (maxR - minR + 1e-6));
      const tvx = Math.sin(now / 1000 * 0.7 + b.seed) * h * 0.05;
      const tvy = -rise * (1 - 0.35 * big);
      const k = 1 - Math.exp(-dt * 1.2);
      b.vx += (tvx - b.vx) * k; b.vy += (tvy - b.vy) * k;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.wob += (0.018 - b.wob) * (1 - Math.exp(-dt * 1.5));
      let inside = false;
      for (const p of tips) if (Math.hypot(p[0] - b.x, p[1] - b.y) < b.R * 0.9) { inside = true; break; }
      if (!b.clear) { if (!inside || age > 2500) b.clear = true; }
      else if (inside && phase === 'charge') { pop(S, b, h, now); assets.sfx?.('sound', 'bubblePop'); continue; }
      if (age > lifeMs) continue;
      if (b.y + b.R < -h * 0.05 || b.x + b.R < -h * 0.05 || b.x - b.R > w + h * 0.05 || b.y - b.R > h * 1.05) continue;
      const fadeIn = clamp01(age / 150), fadeOut = clamp01((lifeMs - age) / 1200);
      drawBubble(ctx, b.x, b.y, b.R, now / 1000, Math.min(fadeIn, fadeOut) * endFade, b.wob, b.seed);
      keep.push(b);
    }
    S.bubbles = keep;

    // 破掉的水珠＋一圈一下子的閃光
    const g = h * 0.9;
    S.drops = S.drops.filter((d) => now - d.born < d.life);
    for (const d of S.drops) {
      const p = (now - d.born) / d.life;
      if (d.ring) {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.7 * endFade;
        ctx.strokeStyle = 'rgba(255,255,255,1)';
        ctx.lineWidth = Math.max(1, d.R * 0.04 * (1 - p));
        ctx.setLineDash([d.R * 0.25, d.R * 0.35]);
        ctx.beginPath(); ctx.arc(d.x, d.y, d.R * (1 + 0.25 * p), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        continue;
      }
      d.vy += g * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      ctx.save();
      ctx.globalAlpha = (1 - p) * endFade;
      const rr = d.r * (1 - 0.4 * p);
      const gr = ctx.createRadialGradient(d.x - rr * 0.3, d.y - rr * 0.3, 0, d.x, d.y, rr);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.6, `hsla(${d.hue},90%,80%,0.55)`);
      gr.addColorStop(1, `hsla(${d.hue},90%,70%,0)`);
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(d.x, d.y, rr, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  },
};

function pop(S, b, h, now) {
  S.drops.push({ ring: true, x: b.x, y: b.y, R: b.R, born: now, life: 160 });
  const n = 10 + Math.floor(b.R / h * 60);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const sp = h * (0.25 + Math.random() * 0.45);
    S.drops.push({ x: b.x + Math.cos(a) * b.R, y: b.y + Math.sin(a) * b.R, vx: Math.cos(a) * sp + b.vx, vy: Math.sin(a) * sp + b.vy,
      r: h * (0.004 + Math.random() * 0.006), born: now, life: 380 + Math.random() * 280, hue: HUES[i % HUES.length] });
  }
}

// 一顆泡泡：x,y 圓心、R 半徑、s 秒（讓顏色流動）、alpha、wob 形狀晃動幅度、seed 每顆不同
function drawBubble(ctx, x, y, R, s, alpha, wob, seed) {
  if (alpha <= 0.01 || R < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 外形：圓形加上兩個慢慢轉的波動
  const N = 48;
  const shape = new Path2D();
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = R * (1 + wob * (0.6 * Math.sin(3 * a + s * 5 + seed) + 0.4 * Math.sin(2 * a - s * 3.7 + seed * 2)));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) shape.lineTo(px, py); else shape.moveTo(px, py);
  }
  shape.closePath();
  ctx.save();
  ctx.clip(shape);
  // 1 本體：中間幾乎透明，越靠邊越白（膜斜看比較厚、反光多）
  const body = ctx.createRadialGradient(x - R * 0.15, y - R * 0.2, R * 0.1, x, y, R * 1.02);
  body.addColorStop(0, 'rgba(255,255,255,0.02)');
  body.addColorStop(0.7, 'rgba(255,255,255,0.04)');
  body.addColorStop(0.9, 'rgba(225,240,255,0.16)');
  body.addColorStop(1, 'rgba(255,255,255,0.38)');
  ctx.fillStyle = body;
  ctx.fillRect(x - R * 1.2, y - R * 1.2, R * 2.4, R * 2.4);
  // 2 彩虹干涉色：另一張小畫布上畫會轉的彩虹＋幾團慢慢繞圈的色塊（顏色流動），用中間淡、邊緣濃的遮罩，再用 screen 疊上來
  const L = filmLayer(R, s, seed);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = alpha * 0.6;
  ctx.drawImage(L.canvas, 0, 0, L.size, L.size, x - L.size / 2, y - L.size / 2, L.size, L.size);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha;
  // 3 反光：左上一塊亮的窗光、右下一道細弧
  ctx.save();
  ctx.translate(x - R * 0.38, y - R * 0.42); ctx.rotate(-0.65); ctx.scale(1, 0.55);
  const hl = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.26);
  hl.addColorStop(0, 'rgba(255,255,255,0.9)');
  hl.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = R * 0.035; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, R * 0.8, 0.25, 1.05); ctx.stroke();
  ctx.restore(); // 取消 clip
  // 4 輪廓：細白邊＋外面一圈很淡的暗邊（在亮背景上也看得出來）
  ctx.lineWidth = Math.max(1, R * 0.03);
  ctx.strokeStyle = 'rgba(70,90,130,0.18)';
  ctx.stroke(shape);
  ctx.lineWidth = Math.max(1, R * 0.018);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke(shape);
  ctx.restore();
}

let OC = null;
function filmLayer(R, s, seed) {
  const size = Math.ceil(R * 2 + 4);
  if (!OC || OC.width < size || OC.width > size * 3) OC = new OffscreenCanvas(size, size);
  const c = OC.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, OC.width, OC.height);
  const cx = size / 2, cy = size / 2;
  c.fillStyle = conic(c, cx, cy, s * 0.5 + seed, 0.85);
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 4; i++) {
    const ang = s * (0.45 + 0.17 * i) * (i % 2 ? -1 : 1) + seed * (i + 1);
    const bx = cx + Math.cos(ang) * R * 0.5, by = cy + Math.sin(ang * 1.3) * R * 0.5;
    const g = c.createRadialGradient(bx, by, 0, bx, by, R * 0.75);
    const hue = HUES[(i * 2 + Math.floor(seed * 3)) % HUES.length];
    g.addColorStop(0, `hsla(${hue},95%,62%,0.85)`);
    g.addColorStop(1, `hsla(${hue},95%,62%,0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  }
  // 遮罩：中間只留一點顏色，越靠邊越濃（膜斜看比較厚）
  c.globalCompositeOperation = 'destination-in';
  const m = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  m.addColorStop(0, 'rgba(0,0,0,0.12)');
  m.addColorStop(0.6, 'rgba(0,0,0,0.2)');
  m.addColorStop(0.86, 'rgba(0,0,0,0.55)');
  m.addColorStop(0.97, 'rgba(0,0,0,0.8)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = m;
  c.fillRect(0, 0, size, size);
  return { canvas: OC, size };
}

function conic(ctx, x, y, start, A) {
  if (!ctx.createConicGradient) return `rgba(255,255,255,${A})`;
  const g = ctx.createConicGradient(start, x, y);
  HUES.forEach((hue, i) => g.addColorStop(i / HUES.length, `hsla(${hue},95%,68%,${A})`));
  g.addColorStop(1, `hsla(${HUES[0]},95%,68%,${A})`);
  return g;
}
