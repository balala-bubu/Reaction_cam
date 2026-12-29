// 效果器的「濾鏡」：按了一直開著。draw(g, src, w, h, t, S)：把 src（目前畫面）加工後畫到 g（空白畫布）。
// 強度由 page/board.js 用透明度疊回原畫面，這裡不用管。只用 canvas 內建的濾鏡和混色，不逐點算，才不會拖慢。
const tmp = (S, k, w, h) => {
  let c = S[k];
  if (!c || c.canvas.width !== w || c.canvas.height !== h) c = S[k] = new OffscreenCanvas(w, h).getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none'; c.globalCompositeOperation = 'source-over';
  return c;
};
const copy = (c, src, filter = 'none', x = 0, y = 0) => { c.globalCompositeOperation = 'copy'; c.filter = filter; c.drawImage(src, x, y, c.canvas.width, c.canvas.height); c.filter = 'none'; c.globalCompositeOperation = 'source-over'; };

function noise(S) {
  if (S.noise) return S.noise;
  const c = new OffscreenCanvas(256, 256), g = c.getContext('2d'), d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return (S.noise = c);
}
function grain(g, S, w, h, alpha, mode = 'overlay') {
  g.save();
  g.globalCompositeOperation = mode; g.globalAlpha = alpha;
  g.fillStyle = g.createPattern(noise(S), 'repeat');
  const x = (Math.random() * 256) | 0, y = (Math.random() * 256) | 0;
  g.translate(-x, -y); g.fillRect(0, 0, w + 256, h + 256);
  g.restore();
}
function vignette(g, w, h, a, col = '10,6,2') {
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  v.addColorStop(0, `rgba(${col},0)`); v.addColorStop(1, `rgba(${col},${a})`);
  g.fillStyle = v; g.fillRect(0, 0, w, h);
}
// 邊緣：原圖跟移一點點的自己相減，剩下的就是輪廓
function edges(S, src, w, h, d) {
  const e = tmp(S, 'edge', w, h), a = tmp(S, 'edgeA', w, h);
  copy(a, src, 'grayscale(1) blur(1px)');
  a.globalCompositeOperation = 'destination-over'; a.filter = 'grayscale(1)'; a.drawImage(src, 0, 0, w, h); a.filter = 'none'; // 模糊會讓最外圈變透明
  copy(e, a.canvas);
  e.drawImage(a.canvas, d, d); // 先蓋在自己上面：移出去的那條邊跟原圖一樣，相減才是黑的
  e.globalCompositeOperation = 'difference';
  e.drawImage(a.canvas, 0, 0);
  return e;
}

export const filters = {
  film(g, src, w, h, t, S) {
    copy(g, src, `sepia(.55) saturate(1.15) contrast(1.08) brightness(${(1.02 + 0.03 * Math.sin(t * 0.021) * Math.sin(t * 0.0073)).toFixed(3)})`, 0, Math.sin(t * 0.013) > 0.985 ? h * 0.006 : 0);
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,176,84,.28)'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    grain(g, S, w, h, 0.2);
    vignette(g, w, h, 0.62);
    const k = Math.floor(t / 90); // 刮痕和灰塵一格一格跳
    if (S.k !== k) { S.k = k; S.scr = Math.random() < 0.45 ? [Math.random(), Math.random() * 0.4 + 0.15] : null; S.dust = Array.from({ length: (Math.random() * 4) | 0 }, () => [Math.random(), Math.random(), Math.random() * 0.004 + 0.0015]); }
    if (S.scr) { g.fillStyle = `rgba(255,240,215,${S.scr[1]})`; g.fillRect(S.scr[0] * w, 0, Math.max(1, w * 0.001), h); }
    g.fillStyle = 'rgba(20,12,6,.7)';
    for (const [x, y, r] of S.dust || []) { g.beginPath(); g.ellipse(x * w, y * h, r * h, r * h * 1.8, x * 6, 0, 7); g.fill(); }
  },
  comic(g, src, w, h, t, S) {
    // 網點：灰階 + 模糊圓點，再把對比拉到極高 → 越暗的地方點越大
    const n = Math.max(5, Math.round(h / 100));
    if (S.n !== n) {
      S.n = n;
      const c = new OffscreenCanvas(n * 2, n * 2), d = c.getContext('2d');
      d.fillStyle = '#fff'; d.fillRect(0, 0, n * 2, n * 2);
      d.globalCompositeOperation = 'multiply';
      for (const [x, y] of [[0, 0], [2, 0], [0, 2], [2, 2], [1, 1]]) { const r = d.createRadialGradient(x * n, y * n, 0, x * n, y * n, n * 1.05); r.addColorStop(0, '#000'); r.addColorStop(1, '#fff'); d.fillStyle = r; d.fillRect(0, 0, n * 2, n * 2); }
      S.dots = c;
    }
    const a = tmp(S, 'dot', w, h);
    copy(a, src, 'grayscale(1) contrast(1.25) brightness(1.3)');
    a.globalAlpha = 0.5; a.fillStyle = a.createPattern(S.dots, 'repeat'); a.fillRect(0, 0, w, h); a.globalAlpha = 1;
    copy(g, a.canvas, 'contrast(9)');
    // 留一點原本的灰階，臉才看得清楚
    g.globalAlpha = 0.42; g.filter = 'grayscale(1) contrast(1.5) brightness(1.12)'; g.drawImage(src, 0, 0, w, h); g.filter = 'none'; g.globalAlpha = 1;
    // 墨線
    const e = edges(S, src, w, h, Math.max(1, Math.round(h / 360))), ink = tmp(S, 'ink', w, h);
    copy(ink, e.canvas, 'brightness(9) contrast(2.2) invert(1)');
    g.globalCompositeOperation = 'multiply'; g.drawImage(ink.canvas, 0, 0); g.globalCompositeOperation = 'source-over';
  },
  neon(g, src, w, h, t, S) {
    copy(g, src, 'saturate(1.6) brightness(.62) contrast(1.15)');
    const tint = g.createLinearGradient(0, 0, w, h);
    tint.addColorStop(0, '#ff2bd6'); tint.addColorStop(0.5, '#6a3bff'); tint.addColorStop(1, '#00d5ff');
    g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.6; g.fillStyle = tint; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
    const e = edges(S, src, w, h, Math.max(1, Math.round(h / 300))), l = tmp(S, 'line', w, h);
    copy(l, e.canvas, 'brightness(8) contrast(1.6)');
    l.globalCompositeOperation = 'multiply'; l.fillStyle = tint; l.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    g.filter = `blur(${Math.max(2, Math.round(h / 90))}px)`; g.globalAlpha = 0.9 + 0.1 * Math.sin(t * 0.004); g.drawImage(l.canvas, 0, 0);
    g.filter = 'none'; g.globalAlpha = 1; g.drawImage(l.canvas, 0, 0);
    g.globalCompositeOperation = 'source-over';
  },
  vhs(g, src, w, h, t, S) {
    // 紅、青兩色錯開
    const d = w * 0.0045 * (1 + 0.5 * Math.sin(t * 0.003)), c = tmp(S, 'ch', w, h);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (const [col, dx] of [['#ff0000', d], ['#00ffff', -d]]) {
      copy(c, src, 'saturate(1.35) contrast(1.05)'); c.globalCompositeOperation = 'multiply'; c.fillStyle = col; c.fillRect(0, 0, w, h);
      g.drawImage(c.canvas, dx - w * 0.008, 0, w * 1.016, h); // 稍微放寬，邊緣才不會露出單色
    }
    g.globalCompositeOperation = 'source-over';
    // 往上捲的扭曲帶：一條一條橫向錯開
    copy(c, g.canvas);
    const by = h - ((t * 0.00014) % 1.3) * h, bh = h * 0.13, n = 14;
    for (let i = 0; i < n; i++) {
      const y = by + (i / n) * bh, sh = Math.ceil(bh / n) + 1;
      if (y < 0 || y + sh > h) continue;
      g.drawImage(c.canvas, 0, y, w, sh, Math.sin(i * 1.7 + t * 0.02) * w * 0.012 * Math.sin((Math.PI * i) / n), y, w, sh);
    }
    if (!S.lines || S.lh !== h) { S.lh = h; const p = Math.max(3, Math.round(h / 240)); S.lines = new OffscreenCanvas(4, p); const q = S.lines.getContext('2d'); q.fillStyle = 'rgba(0,0,0,.26)'; q.fillRect(0, 0, 4, Math.ceil(p / 2)); }
    g.fillStyle = g.createPattern(S.lines, 'repeat'); g.fillRect(0, 0, w, h);
    grain(g, S, w, h, 0.16);
    // 最下面的雜訊
    g.save(); g.beginPath(); g.rect(0, h * 0.972, w, h * 0.028); g.clip(); grain(g, S, w, h, 0.75, 'source-over'); g.restore();
    vignette(g, w, h, 0.35, '0,0,16');
  },
  pixel(g, src, w, h, t, S) {
    const ph = 72, pw = Math.round((ph * w) / h), c = tmp(S, 'px', pw, ph);
    c.imageSmoothingQuality = 'high';
    copy(c, src, 'saturate(1.5) contrast(1.2)');
    g.imageSmoothingEnabled = false; copy(g, c.canvas); g.imageSmoothingEnabled = true;
    const s = h / ph;
    if (S.ps !== s) { S.ps = s; const k = Math.max(2, Math.round(s)); S.cell = new OffscreenCanvas(k, k); const q = S.cell.getContext('2d'); q.fillStyle = 'rgba(0,0,0,.2)'; q.fillRect(0, k - 1, k, 1); q.fillRect(k - 1, 0, 1, k); q.fillStyle = 'rgba(255,255,255,.12)'; q.fillRect(0, 0, k - 1, 1); S.ck = s / k; }
    const pat = g.createPattern(S.cell, 'repeat'); pat.setTransform(new DOMMatrix().scale(S.ck));
    g.fillStyle = pat; g.fillRect(0, 0, w, h);
  },
  dream(g, src, w, h, t, S) {
    const c = tmp(S, 'soft', w >> 2, h >> 2); // 縮小再模糊，便宜很多
    copy(c, src, `blur(${Math.max(2, Math.round(h / 110))}px) brightness(1.05) saturate(1.3)`);
    copy(g, src, 'saturate(1.08) brightness(.97)');
    g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.5; g.drawImage(c.canvas, 0, 0, w, h);
    g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.55;
    const p = g.createLinearGradient(0, 0, w, h); p.addColorStop(0, '#ff9ecb'); p.addColorStop(1, '#a9b8ff');
    g.fillStyle = p; g.fillRect(0, 0, w, h);
    // 慢慢飄的光斑
    S.b ||= Array.from({ length: 12 }, () => [Math.random(), Math.random(), 0.03 + Math.random() * 0.07, Math.random() * 6.3]);
    g.globalCompositeOperation = 'screen';
    for (const [x, y, r, f] of S.b) {
      const X = (x + Math.sin(t * 0.00012 + f) * 0.04) * w, Y = (((y - t * 0.000012 * (1 + r * 8)) % 1) + 1) % 1 * h, R = r * h, q = g.createRadialGradient(X, Y, 0, X, Y, R);
      q.addColorStop(0, 'rgba(255,226,240,.55)'); q.addColorStop(0.7, 'rgba(255,210,235,.35)'); q.addColorStop(1, 'rgba(255,210,235,0)');
      g.globalAlpha = 0.35 + 0.25 * Math.sin(t * 0.0011 + f * 3); g.fillStyle = q; g.fillRect(X - R, Y - R, R * 2, R * 2);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  },
};
