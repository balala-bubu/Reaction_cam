// 效果：極光之門（切換型，原創設計）——身後裂開一道直立的光縫，撐成尖葉形的門，人被拉長吸進去，門合上
//
//   out  門打開（openMs）→ 人被吸進門中心（pullMs）→ 門合成一條線消失（closeMs）
//   gone 一直隱形
//   in   門打開 → 人從門裡出來 → 門在身後合上
// 門畫在「背景之上、人之下」；全部用光疊（lighter），畫面壓暗、門的光照在背景和人身上。
// 背景與遮罩用 src/page/scene.js（先「拍背景」最乾淨）。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const STRIPS = 90, RAYS = 84, STARS = 130, MOTES = 60;
const TEAL = '60,255,200', BLUE = '70,150,255', VIOLET = '170,90,255';
const COLS = [TEAL, BLUE, VIOLET];

export default {
  name: 'auroraGate',
  toggle: true,
  needs: 'segmentation',
  description: '極光之門：身後打開尖葉形光門，把人吸進去（第一次觸發）／從門裡回來（第二次觸發）',
  params: { openMs: '開門多久，預設 1000', pullMs: '吸進去多久，預設 1000', closeMs: '關門多久，預設 700' },
  duration(o, phase) { return (o.openMs ?? 1000) * (phase === 'in' ? 0.7 : 1) + (o.pullMs ?? 1000) + (o.closeMs ?? 700); },

  draw(ctx, w, h, t, o, assets) {
    const { scene, phase } = assets;
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    if (!scene) return;
    if (phase === 'gone') { scene.drawEmpty(ctx, w, h, now); return; }
    if (S.w !== w || S.h !== h) setup(S, w, h);
    if (S.phase !== phase) { S.phase = phase; S.cx = null; }
    if (S.cx == null) locate(S, w, h, scene, 1);
    else if (t < (o.openMs ?? 1000) + 300 && S.maskAt !== scene.maskAt) locate(S, w, h, scene, 0.25); // 開門時跟著人
    S.maskAt = scene.maskAt;

    const tOpen = (o.openMs ?? 1000) * (phase === 'in' ? 0.7 : 1), tPull = o.pullMs ?? 1000, tClose = o.closeMs ?? 700;
    const open = t / tOpen, pull = clamp01((t - tOpen) / tPull), close = clamp01((t - tOpen - tPull) / tClose);
    const p = phase === 'in' ? 1 - pull : pull;            // 0＝人完整、1＝完全在門裡
    const tall = smooth(open, 0, 0.35) * (1 - smooth(close, 0.55, 1));
    const wide = (0.015 + 0.985 * smooth(open, 0.25, 1) * (1 + 0.05 * Math.sin(open * 9) * (1 - clamp01(open)))) * (1 - 0.985 * smooth(close, 0, 0.6));
    const lit = smooth(open, 0, 0.5) * (1 - smooth(close, 0.5, 1)); // 門對環境的影響
    const flash = Math.max(bump(pull, phase === 'in' ? 0.08 : 0.9, 0.12), bump(close, 0.58, 0.14));
    const sec = t / 1000, G = { cx: S.cx, cy: S.cy, a: S.a * wide, b: S.b * tall, sec };

    // 1. 留一份即時畫面，背景蓋掉人
    S.lctx.globalCompositeOperation = 'copy';
    S.lctx.drawImage(ctx.canvas, 0, 0);
    scene.drawEmpty(ctx, w, h, now);

    ctx.save();
    // 2. 壓暗、偏藍紫，再把門的光打在背景上
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = mix([255, 255, 255], [82, 88, 140], lit);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, G.cx, G.cy, 1.25 * h, TEAL, 0.2 * lit);
    glow(ctx, G.cx, G.cy, 0.9 * h, VIOLET, 0.22 * lit);

    // 3. 門
    if (tall > 0.01) { inside(ctx, S, G, wide, p); rim(ctx, S, G, wide, h); }
    ctx.restore();

    // 4. 人（在門前面），被吸的時候一條一條往門中心縮
    if (p < 0.995 && scene.mask) {
      const P = S.pctx;
      P.globalCompositeOperation = 'copy';
      P.drawImage(S.live, 0, 0);
      P.globalCompositeOperation = 'destination-in';
      P.drawImage(scene.core || scene.mask, 0, 0, w, h); // 沒擴大的遮罩：背景變暗後，擴大的那圈會變成灰邊
      // 門在背後：人稍微變暗，邊緣和兩側被染上門的顏色；越進去越亮
      P.globalCompositeOperation = 'source-atop';
      P.fillStyle = `rgba(14,16,48,${0.3 * lit})`;
      P.fillRect(0, 0, w, h);
      const g = P.createLinearGradient(G.cx - S.a, 0, G.cx + S.a, 0);
      const k = lit * (0.3 + 0.4 * p);
      g.addColorStop(0, `rgba(${TEAL},${k})`); g.addColorStop(0.4, `rgba(${BLUE},${0.45 * p})`);
      g.addColorStop(0.6, `rgba(${BLUE},${0.45 * p})`); g.addColorStop(1, `rgba(${VIOLET},${k})`);
      P.fillStyle = g; P.fillRect(0, 0, w, h);
      if (p <= 0) ctx.drawImage(S.person, 0, 0);
      else suck(ctx, S, G, w, h, p, sec);
    }

    // 5. 被吸進門裡的光點、關門的閃光（蓋在人前面）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    motes(ctx, S, G, h, lit * (phase === 'in' && pull > 0 ? 0.6 : 1), sec);
    if (flash > 0.01) {
      glow(ctx, G.cx, G.cy, 0.75 * h, '190,240,255', 0.75 * flash);
      ctx.save(); ctx.translate(G.cx, G.cy); ctx.scale(2.6, 0.05); glow(ctx, 0, 0, 0.5 * h, '220,250,255', 0.8 * flash); ctx.restore();
    }
    ctx.restore();
  },
};

const bump = (x, c, r) => { const d = Math.abs(x - c) / r; return x <= 0 || x >= 1 || d >= 1 ? 0 : (1 - d) * (1 - d); };
const mix = (a, b, k) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;

function glow(ctx, x, y, r, c, a) {
  if (a <= 0.003) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.35, `rgba(${c},${a * 0.42})`); g.addColorStop(1, `rgba(${c},0)`);
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// 門框上的點：side ±1、v 從上（-1）到下（1）；上下是尖的，邊緣像布幕一樣飄
function edge(G, side, v, k = 1, ph = 0) {
  const e = 1 - v * v;
  const wob = 1 + 0.05 * Math.sin(v * 5 + G.sec * 2.6 + ph + side) + 0.03 * Math.sin(v * 11 - G.sec * 3.7 + ph * 2);
  return [G.cx + side * G.a * k * e * wob + 0.02 * G.a * Math.sin(v * 3 + G.sec * 1.7), G.cy + G.b * v * (0.94 + 0.06 * k)];
}
function trace(ctx, G, k = 1, ph = 0) {
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const q = edge(G, 1, -1 + i / 20, k, ph); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
  for (let i = 40; i >= 0; i--) { const q = edge(G, -1, -1 + i / 20, k, ph); ctx.lineTo(q[0], q[1]); }
  ctx.closePath();
}

// 門裡面：深夜藍的空間，星點往外流、中間一團遠光
function inside(ctx, S, G, wide, p) {
  ctx.save();
  trace(ctx, G); ctx.clip();
  ctx.globalCompositeOperation = 'source-over';
  const R = Math.max(G.b, S.a), x0 = G.cx - R * 1.2, y0 = G.cy - R * 1.2;
  const g = ctx.createRadialGradient(G.cx, G.cy, 0, G.cx, G.cy, R * 1.1);
  g.addColorStop(0, 'rgb(60,96,170)'); g.addColorStop(0.25, 'rgb(30,38,104)'); g.addColorStop(0.65, 'rgb(13,14,52)'); g.addColorStop(1, 'rgb(8,30,48)');
  ctx.globalAlpha = Math.min(1, 0.4 + wide);
  ctx.fillStyle = g; ctx.fillRect(x0, y0, R * 2.4, R * 2.4);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  // 往深處飄的光帶
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const c = COLS[i % 3], y = (i - 2) * 0.32 * G.b;
    ctx.beginPath();
    for (let j = 0; j <= 24; j++) {
      const u = j / 12 - 1;
      const yy = G.cy + y * (0.35 + 0.65 * Math.abs(u)) + 0.07 * R * Math.sin(u * 4 + i * 2 + G.sec * 1.8);
      j ? ctx.lineTo(G.cx + u * S.a, yy) : ctx.moveTo(G.cx + u * S.a, yy);
    }
    for (const [lw, al] of [[0.2, 0.05], [0.1, 0.07], [0.035, 0.1]]) { ctx.lineWidth = lw * R; ctx.strokeStyle = `rgba(${c},${al})`; ctx.stroke(); }
  }
  for (const s of S.stars) {
    const z = (s.z + G.sec * (0.18 + 0.5 * p)) % 1, r = z * z * R * 1.25, x = G.cx + Math.cos(s.a) * r, y = G.cy + Math.sin(s.a) * r;
    const len = (0.01 + 0.06 * p) * R * z;
    ctx.strokeStyle = `rgba(${s.c},${0.9 * Math.min(1, z * 3) * s.l})`;
    ctx.lineWidth = Math.max(1, 0.006 * R * z * s.l);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(s.a) * len, y + Math.sin(s.a) * len + 0.5); ctx.stroke();
  }
  glow(ctx, G.cx, G.cy, 0.5 * R, '150,210,255', 0.35 + 0.35 * p);
  ctx.restore();
}

// 門框：極光布幕（往外散的光束）＋幾層飄動的光邊
function rim(ctx, S, G, wide, h) {
  const thin = 0.35 + 0.65 * Math.min(1, wide);
  for (const r of S.rays) {
    const [x, y] = edge(G, r.side, r.v);
    const n = 0.55 + 0.45 * Math.sin(G.sec * r.f + r.p) * Math.sin(r.v * 7 + G.sec * 1.3);
    const len = h * r.len * n * thin, wd = h * r.wd;
    if (len < 1) continue;
    // 往外、偏上飄（極光的方向）
    const ang = Math.atan2(r.v * 0.9 - 0.55, r.side * (1 - r.v * r.v + 0.25));
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.globalAlpha = 0.34 * n * Math.min(1, G.b / (0.3 * h));
    ctx.drawImage(S.spr[r.c], -len * 0.08, -wd / 2, len, wd);
    ctx.restore();
  }
  ctx.lineJoin = 'round';
  const L = [[1.05, 0, VIOLET, 0.09, 0.07], [1.02, 2, BLUE, 0.05, 0.12], [1, 0, TEAL, 0.026, 0.3], [0.97, 4, VIOLET, 0.011, 0.45], [1.0, 0, '205,255,240', 0.0065, 0.85], [1.04, 3, TEAL, 0.004, 0.5]];
  for (const [k, ph, c, lw, al] of L) {
    trace(ctx, G, k, ph);
    ctx.lineWidth = Math.max(1, lw * h * thin); ctx.strokeStyle = `rgba(${c},${al})`; ctx.stroke();
  }
}

// 人切成橫條：離門中心越近越先進去，遠的（頭頂、畫面下緣）拖成尾巴最後才被拉走
function suck(ctx, S, G, w, h, p, sec) {
  const far = Math.max(G.cy, h - G.cy), sh = h / STRIPS;
  const map = (y) => {
    const d = (y - G.cy) / far, q = smooth(p * 1.55 - Math.abs(d) * 0.55, 0, 1);
    return { y: G.cy + (y - G.cy) * (1 - q), s: Math.pow(1 - q, 1.25), q, d };
  };
  // 先不透明地拼在另一張畫布上（這時 S.live 已經用完），再整張淡掉下緣；一條條各自半透明會出現橫紋
  const L = S.lctx;
  L.globalCompositeOperation = 'source-over';
  L.clearRect(0, 0, w, h);
  for (let i = 0; i < STRIPS; i++) {
    const y = i * sh, m = map(y), n = map(y + sh);
    if (m.q > 0.995 && n.q > 0.995) continue;
    const sw = Math.max(1, w * m.s), dx = Math.sin(m.d * 5 + sec * 9) * 0.05 * h * m.q * (1 - m.q) * 4;
    L.drawImage(S.person, 0, y, w, Math.min(sh + 1, h - y), G.cx - G.cx * m.s + dx, m.y, sw, Math.max(1, n.y - m.y) + 1);
  }
  // 畫面下緣本來就切斷的身體：一離開下緣就淡掉，不會露出平平的切口
  const yb = map(h).y, k = smooth(h - yb, 0, 0.08 * h);
  if (k > 0) {
    const g = L.createLinearGradient(0, G.cy + (yb - G.cy) * 0.25, 0, yb + 1);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, `rgba(0,0,0,${1 - k})`);
    L.globalCompositeOperation = 'destination-in';
    L.fillStyle = g; L.fillRect(0, 0, w, h);
  }
  ctx.drawImage(S.live, 0, 0);
}

function motes(ctx, S, G, h, a, sec) {
  if (a < 0.02) return;
  for (const m of S.motes) {
    const f = (m.o + sec * m.sp) % 1, r = (1 - f * f) * m.r * h + 0.03 * h, an = m.a + f * 1.3;
    const x = G.cx + Math.cos(an) * r * 1.25, y = G.cy + Math.sin(an) * r, s = m.s * h * (0.4 + 0.6 * f);
    ctx.globalAlpha = a * Math.sin(f * Math.PI) * 0.8;
    ctx.drawImage(S.dot[m.c], x - s, y - s, s * 2, s * 2);
  }
  ctx.globalAlpha = 1;
}

function setup(S, w, h) {
  S.w = w; S.h = h; S.phase = null;
  const mk = (W, H) => { const c = new OffscreenCanvas(W, H); return [c, c.getContext('2d')]; };
  [S.live, S.lctx] = mk(w, h);
  [S.person, S.pctx] = mk(w, h);
  // 光束：根部亮、往外淡，上下邊也是軟的
  S.spr = COLS.map((c) => {
    const [cv, x] = mk(128, 32);
    const g = x.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.08, `rgba(${c},1)`); g.addColorStop(0.4, `rgba(${c},.35)`); g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 128, 32);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, 32);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = v; x.fillRect(0, 0, 128, 32);
    return cv;
  });
  S.dot = COLS.map((c) => {
    const [cv, x] = mk(32, 32), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, `rgba(${c},.8)`); g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return cv;
  });
  const R = (a, b) => a + Math.random() * (b - a);
  S.rays = Array.from({ length: RAYS }, (_, i) => {
    const v = -0.97 + 1.94 * ((i >> 1) + Math.random()) / (RAYS / 2);
    return { side: i % 2 ? 1 : -1, v: Math.min(0.98, v), len: R(0.12, 0.34), wd: R(0.035, 0.09), f: R(1.5, 4), p: R(0, 6.28), c: v < -0.2 ? (Math.random() < 0.6 ? 2 : 1) : (Math.random() < 0.7 ? 0 : 1) };
  });
  S.stars = Array.from({ length: STARS }, () => ({ a: R(0, 6.28), z: Math.random(), l: R(0.4, 1), c: ['255,255,255', '170,255,230', '205,180,255'][(Math.random() * 3) | 0] }));
  S.motes = Array.from({ length: MOTES }, () => ({ a: R(0, 6.28), o: Math.random(), sp: R(0.35, 0.8), r: R(0.35, 0.8), s: R(0.006, 0.018), c: (Math.random() * 3) | 0 }));
}

// 門開在人的正後方：用遮罩找人的左右範圍
function locate(S, w, h, scene, k) {
  let cx = S.cx ?? w / 2, half = 0.3 * h;
  const d = scene.raw, mw = scene.maskW, mh = scene.maskH;
  if (d && mw) {
    let n = 0, sx = 0, sxx = 0;
    for (let y = 0; y < mh; y += 3) for (let x = 0; x < mw; x += 3) if (d[y * mw + x] > 128) { n++; sx += x; sxx += x * x; }
    if (n > 20) { const m = sx / n; cx = (m / mw) * w; half = 1.8 * Math.sqrt(Math.max(0, sxx / n - m * m)) / mw * w; }
  }
  cx = Math.min(0.8 * w, Math.max(0.2 * w, cx));
  S.cx = k === 1 ? cx : S.cx + (cx - S.cx) * k;
  S.cy = 0.49 * h;
  S.b = 0.5 * h;
  const a = Math.min(0.42 * w, Math.max(0.42 * h, half * 1.3));
  S.a = k === 1 ? a : S.a + (a - S.a) * k; // 至少比人寬一點，兩邊看得到門
}
