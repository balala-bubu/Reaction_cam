// 效果器的「特效」：按一下放一次。draw(ctx, w, h, t毫秒, state, { face })，face＝{x, y, r}（像素；沒看到臉就是畫面中上）。
// 位置都用時間直接算（不逐幀累加），掉幀也不會變慢。
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const env = (t, ms, a, b) => smooth(t / a) * smooth((ms - t) / b);
const rnd = (a, b) => a + Math.random() * (b - a);
const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

function sprite(size, paint) { const c = new OffscreenCanvas(size, size); paint(c.getContext('2d'), size); return c; }
let heartS = null, flakeS = null;
const heart = () => (heartS ||= ['#ff5c8a', '#ff8fb3', '#ff3b5f'].map((col) => sprite(128, (g, s) => {
  const p = new Path2D('M0 38C-50 4-46-38-22-38C-9-38-2-29 0-21C2-29 9-38 22-38C46-38 50 4 0 38Z');
  g.translate(s / 2, s / 2);
  g.shadowColor = col; g.shadowBlur = 16;
  const gr = g.createRadialGradient(-14, -18, 2, 0, 0, 56);
  gr.addColorStop(0, '#ffe3ec'); gr.addColorStop(0.35, col); gr.addColorStop(1, '#c81e4e');
  g.fillStyle = gr; g.fill(p);
})));
const flake = () => (flakeS ||= sprite(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(235,243,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
}));

// 把目前的畫面複製一份（特效要移動畫面本身時用）
function grab(S, ctx, w, h) {
  if (!S.buf || S.buf.width !== w || S.buf.height !== h) { S.buf = new OffscreenCanvas(w, h); S.bctx = S.buf.getContext('2d'); }
  S.bctx.globalCompositeOperation = 'copy';
  S.bctx.drawImage(ctx.canvas, 0, 0);
  return S.buf;
}

const PAPER = [[255, 201, 60], [255, 107, 87], [47, 123, 255], [62, 207, 142], [190, 110, 255], [255, 255, 255]];

export const shots = {
  confetti: {
    ms: 5500,
    draw(ctx, w, h, t, S) {
      S.p ||= make(300, (i) => {
        const left = i % 2 === 0, a = rnd(0.62, 1.42), v = rnd(1.8, 4.4);
        return { x: left ? -0.02 : 1.02, vx: Math.cos(a) * v * (left ? 1 : -1) * 0.7, vy: -Math.sin(a) * v, d: rnd(0, 0.25), k: rnd(1.7, 2.6), g: rnd(0.2, 0.4),
          s: rnd(0.016, 0.032), rib: Math.random() < 0.18, c: PAPER[i % PAPER.length], r: rnd(0, 6.3), vr: rnd(-4, 4), f: rnd(0, 6.3), vf: rnd(6, 13), sw: rnd(0.01, 0.03) };
      });
      ctx.save();
      ctx.globalAlpha = smooth((5500 - t) / 900);
      for (const p of S.p) {
        const u = t / 1000 - p.d; if (u < 0) continue;
        const e = (1 - Math.exp(-p.k * u)) / p.k; // 空氣阻力：衝出去很快就慢下來，之後飄落
        const x = (p.x + p.vx * e) * w + Math.sin(u * 2.4 + p.f) * p.sw * w * Math.min(1, u);
        const y = (0.98 + p.vy * e + p.g * (u - e)) * h;
        if (y > h * 1.05) continue;
        const flip = Math.cos(p.f + p.vf * u), s = p.s * h, lit = 0.62 + 0.38 * Math.abs(flip);
        ctx.setTransform(1, 0, 0, 1, x, y);
        ctx.rotate(p.r + p.vr * u);
        ctx.fillStyle = `rgb(${p.c.map((v) => Math.round(v * lit)).join()})`;
        if (p.rib) { // 捲彩帶
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = s * 0.32; ctx.lineCap = 'round'; ctx.beginPath();
          for (let k = 0; k <= 12; k++) ctx.lineTo((k - 6) * s * 0.42, Math.sin(k * 1.1 + u * 7) * s * 0.5);
          ctx.stroke();
        } else ctx.fillRect(-s / 2, -s * 0.8 * flip * 0.5, s, s * 0.8 * flip);
      }
      ctx.restore();
    },
  },
  hearts: {
    ms: 6000,
    draw(ctx, w, h, t, S) {
      S.p ||= make(46, () => { const z = Math.random(); return { z, x: rnd(-0.02, 1.02), d: rnd(0, 3.4), v: 0.3 + z * 0.3, s: 0.035 + z * z * 0.085, f: rnd(0, 6.3), c: (Math.random() * 3) | 0 }; }).sort((a, b) => a.z - b.z);
      const E = env(t, 6000, 400, 900), sp = heart();
      ctx.save();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,120,160,.30)'); g.addColorStop(1, 'rgba(255,120,160,.06)');
      ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = E; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
      for (const p of S.p) {
        const u = t / 1000 - p.d; if (u < 0) continue;
        const y = (-0.12 + p.v * u) * h; if (y > h * 1.15) continue;
        const s = p.s * h * 1.7 * (1 + 0.06 * Math.sin(u * 7 + p.f));
        ctx.globalAlpha = E * (0.55 + 0.4 * p.z);
        ctx.setTransform(1, 0, 0, 1, p.x * w + Math.sin(u * 1.7 + p.f) * 0.025 * w, y);
        ctx.rotate(Math.sin(u * 1.3 + p.f) * 0.35);
        ctx.drawImage(sp[p.c], -s / 2, -s / 2, s, s);
      }
      ctx.restore();
    },
  },
  spotlight: {
    ms: 7000,
    draw(ctx, w, h, t, S, { face }) {
      const E = env(t, 7000, 350, 600), flick = t < 420 ? (Math.sin(t * 0.09) > -0.2 ? 1 : 0.35) : 1;
      S.x = S.x == null ? face.x : S.x + (face.x - S.x) * 0.12; S.y = S.y == null ? face.y : S.y + (face.y - S.y) * 0.12;
      const R = Math.max(h * 0.42, face.r * 2.3), y = S.y + h * 0.06;
      ctx.save();
      const g = ctx.createRadialGradient(S.x, y, R * 0.55, S.x, y, R * 1.25);
      g.addColorStop(0, 'rgba(4,5,14,0)'); g.addColorStop(1, 'rgba(4,5,14,.86)');
      ctx.globalAlpha = E; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // 光柱：從上方照下來，邊緣模糊
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = E * flick;
      const topX = S.x + (w / 2 - S.x) * 0.35;
      ctx.filter = `blur(${Math.round(h * 0.03)}px)`;
      const b = ctx.createLinearGradient(0, 0, 0, y + R);
      b.addColorStop(0, 'rgba(255,244,214,.34)'); b.addColorStop(1, 'rgba(255,240,205,.03)');
      ctx.fillStyle = b; ctx.beginPath();
      ctx.moveTo(topX - w * 0.03, -h * 0.1); ctx.lineTo(topX + w * 0.03, -h * 0.1); ctx.lineTo(S.x + R * 1.02, y + R); ctx.lineTo(S.x - R * 1.02, y + R); ctx.fill();
      ctx.filter = 'none';
      const c = ctx.createRadialGradient(S.x, y, 0, S.x, y, R);
      c.addColorStop(0, 'rgba(255,238,200,.16)'); c.addColorStop(1, 'rgba(255,238,200,0)');
      ctx.fillStyle = c; ctx.fillRect(0, 0, w, h);
      // 光裡飄的灰塵
      S.p ||= make(26, () => ({ x: rnd(-1, 1), y: Math.random(), s: rnd(0.002, 0.005), f: rnd(0, 6.3) }));
      for (const p of S.p) {
        const v = (p.y + t * 0.00003) % 1, s = p.s * h * 4;
        ctx.globalAlpha = E * 0.5 * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(t * 0.002 + p.f));
        ctx.drawImage(flake(), topX + (S.x + p.x * R * 0.9 - topX) * v + Math.sin(t * 0.0007 + p.f) * w * 0.01, v * (y + R), s, s);
      }
      ctx.restore();
    },
  },
  speedlines: {
    ms: 2600,
    draw(ctx, w, h, t, S, { face }) {
      const E = smooth((2600 - t) / 250), punch = 1 + 0.1 * smooth(t / 90) + 0.05 * Math.exp(-t / 160);
      const img = grab(S, ctx, w, h), x = face.x, y = face.y;
      ctx.save();
      const z = 1 + (punch - 1) * E;
      ctx.drawImage(img, x - x * z, y - y * z, w * z, h * z);
      const step = Math.floor(t / 70); // 一格一格跳，像漫畫
      if (S.step !== step) { S.step = step; S.l = make(110, (i) => ({ a: ((i + Math.random()) / 110) * Math.PI * 2, r: rnd(0.95, 1.5), w: rnd(0.004, 0.024) })); }
      const far = Math.hypot(w, h), rx = Math.max(w * 0.27, face.r * 1.6), ry = Math.max(h * 0.4, face.r * 1.9);
      ctx.globalAlpha = E; ctx.fillStyle = '#0b0b10'; ctx.beginPath();
      for (const l of S.l) {
        const c = Math.cos(l.a), s = Math.sin(l.a);
        ctx.moveTo(x + c * rx * l.r, y + s * ry * l.r);
        ctx.lineTo(x + Math.cos(l.a - l.w) * far, y + Math.sin(l.a - l.w) * far); ctx.lineTo(x + Math.cos(l.a + l.w) * far, y + Math.sin(l.a + l.w) * far); ctx.closePath();
      }
      ctx.fill();
      const f = Math.max(0, 1 - t / 130);
      if (f) { ctx.globalAlpha = f * 0.8; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.restore();
    },
  },
  snow: {
    ms: 10000,
    draw(ctx, w, h, t, S) {
      S.p ||= make(190, () => { const z = Math.random() ** 1.6; return { z, x: rnd(-0.1, 1.1), y: Math.random(), v: 0.1 + z * 0.2, s: 0.01 + z * 0.045, f: rnd(0, 6.3), k: rnd(0.4, 1.1) }; });
      const E = env(t, 10000, 900, 1400), sp = flake();
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = E * 0.35; ctx.fillStyle = '#6f9be0'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
      const u = t / 1000;
      for (const p of S.p) {
        const y = ((p.y + p.v * u) % 1.1) - 0.05, x = p.x + Math.sin(u * p.k + p.f) * 0.02 + 0.012 * u * p.z, s = p.s * h;
        ctx.globalAlpha = E * (0.45 + 0.5 * p.z);
        ctx.drawImage(sp, ((x + 0.1) % 1.2 - 0.1) * w, y * h, s, s);
      }
      ctx.restore();
    },
  },
  quake: {
    ms: 1800,
    draw(ctx, w, h, t, S) {
      const a = Math.pow(1 - t / 1800, 1.4) * smooth(t / 60), img = grab(S, ctx, w, h), z = 1 + 0.09 * a;
      const dx = a * 0.026 * w * (Math.sin(t * 0.083) * 0.6 + Math.sin(t * 0.19 + 1) * 0.4), dy = a * 0.045 * h * (Math.sin(t * 0.107 + 2) * 0.6 + Math.sin(t * 0.23) * 0.4);
      ctx.save();
      ctx.translate(w / 2 + dx, h / 2 + dy); ctx.rotate(a * 0.016 * Math.sin(t * 0.061)); ctx.scale(z, z);
      ctx.drawImage(img, -w / 2, -h / 2);
      ctx.globalAlpha = 0.3 * a; // 殘影
      ctx.drawImage(img, -w / 2 - dx * 1.4, -h / 2 - dy * 1.4);
      ctx.restore();
    },
  },
};
