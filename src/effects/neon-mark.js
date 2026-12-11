// 效果：螢光 O／X（比 O、比叉叉）
//   0～0.3 秒  像霓虹燈點亮：線條一筆畫出來（O 繞一圈、X 兩筆），閃兩下
//   畫完那一下 往外噴一圈螢光粒子＋彈一下
//   全程      畫面四邊亮起同色光暈（呼吸），邊緣冒出小光點往內飄
//   最後 0.4 秒 淡掉
// mark：'O' 或 'X'；color：主色（預設 O 螢光綠、X 螢光紅）。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const COLORS = { O: [57, 255, 136], X: [255, 45, 85] };

export default {
  name: 'neonMark',
  description: '螢光 O／X：畫面中間一筆畫出霓虹 O 或 X，噴出螢光粒子，畫面四邊亮起同色光暈',
  params: {
    mark: '"O" 或 "X"',
    color: '主色 [r, g, b]，預設 O 螢光綠、X 螢光紅',
    durationMs: '總長度，預設 2000',
    size: '符號大小（畫面高的幾倍），預設 0.62',
  },
  duration: (o) => o.durationMs ?? 2000,

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const mark = o.mark === 'X' ? 'X' : 'O';
    const [r, g, b] = o.color || COLORS[mark];
    const col = (al) => `rgba(${r},${g},${b},${al})`;
    const dur = o.durationMs ?? 2000;
    const fade = 1 - clamp01((t - (dur - 400)) / 400);
    const drawMs = mark === 'O' ? 280 : 300;
    const p = clamp01(t / drawMs);                 // 畫到哪
    const done = t >= drawMs;
    // 霓虹點亮時閃兩下
    const flick = t < drawMs + 160 && ((t > drawMs + 20 && t < drawMs + 60) || (t > drawMs + 110 && t < drawMs + 140)) ? 0.35 : 1;
    const pop = done ? 1 + 0.16 * Math.exp(-(t - drawMs) / 120) * Math.cos((t - drawMs) / 45) : 1;
    const size = (o.size ?? 0.62) * h;
    const cx = w / 2, cy = h / 2;
    const lw = size * 0.075;
    const A = fade * flick;

    ctx.save();
    // 1. 稍微壓暗＋四邊光暈（呼吸）
    ctx.fillStyle = `rgba(0,0,0,${0.22 * fade * clamp01(t / 120)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const breathe = 0.75 + 0.25 * Math.sin(t / 140);
    const ga = fade * clamp01(t / 180) * breathe * (done ? 1 : 0.6);
    const ew = h * 0.22;
    const edge = (x0, y0, x1, y1, x, y, ww, hh) => {
      const G = ctx.createLinearGradient(x0, y0, x1, y1);
      G.addColorStop(0, col(0.75 * ga)); G.addColorStop(0.35, col(0.28 * ga)); G.addColorStop(1, col(0));
      ctx.fillStyle = G; ctx.fillRect(x, y, ww, hh);
    };
    edge(0, 0, 0, ew, 0, 0, w, ew);
    edge(0, h, 0, h - ew, 0, h - ew, w, ew);
    edge(0, 0, ew, 0, 0, 0, ew, h);
    edge(w, 0, w - ew, 0, w - ew, 0, ew, h);
    // 邊緣冒出來的小光點
    S.edge ||= [];
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    if (t < dur - 500) for (let k = 0; k < 40 * dt; k++) S.edge.push(edgeSpark(w, h));
    drawSparks(ctx, S.edge, dt, col, h, fade);

    // 2. 符號：粗光暈 → 中間色 → 白芯
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pass = (width, style, blur) => {
      ctx.lineWidth = width; ctx.strokeStyle = style;
      ctx.shadowColor = col(1); ctx.shadowBlur = blur;
      strokeMark(ctx, mark, size, p);
    };
    pass(lw * 2.6, col(0.22 * A), size * 0.12);
    pass(lw * 1.3, col(0.85 * A), size * 0.06);
    pass(lw * 0.45, `rgba(255,255,255,${0.95 * A})`, size * 0.03);
    ctx.shadowBlur = 0;
    // 筆頭的亮點（畫的過程中）
    if (!done) {
      const [hx, hy] = headPoint(mark, size, p);
      const G = ctx.createRadialGradient(hx, hy, 0, hx, hy, lw * 2.2);
      G.addColorStop(0, 'rgba(255,255,255,0.95)'); G.addColorStop(0.4, col(0.7)); G.addColorStop(1, col(0));
      ctx.fillStyle = G; ctx.beginPath(); ctx.arc(hx, hy, lw * 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 3. 畫完那一下：沿著符號往外噴的粒子
    if (done && !S.burst) {
      S.burst = [];
      for (let k = 0; k < 90; k++) {
        const [x, y, nx, ny] = markPoint(mark, size, Math.random());
        const sp = (0.25 + Math.random() * 0.55) * h;
        S.burst.push({ x: cx + x, y: cy + y, vx: nx * sp + (Math.random() - 0.5) * 0.1 * h, vy: ny * sp + (Math.random() - 0.5) * 0.1 * h, life: 0, max: 0.5 + Math.random() * 0.6, r: (0.004 + Math.random() * 0.008) * h, white: Math.random() < 0.35 });
      }
    }
    if (S.burst) drawSparks(ctx, S.burst, dt, col, h, fade, 2.2);
    ctx.restore();
  },
};

function strokeMark(ctx, mark, R, p) {
  ctx.beginPath();
  if (mark === 'O') {
    const r = R * 0.42;
    ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * easeOut(p) * 1.0001);
  } else {
    const L = R * 0.4;
    const p1 = easeOut(p / 0.5), p2 = easeOut((p - 0.5) / 0.5);
    ctx.moveTo(-L, -L); ctx.lineTo(-L + 2 * L * p1, -L + 2 * L * p1);
    if (p2 > 0) { ctx.moveTo(L, -L); ctx.lineTo(L - 2 * L * p2, -L + 2 * L * p2); }
  }
  ctx.stroke();
}

function headPoint(mark, R, p) {
  if (mark === 'O') { const a = -Math.PI / 2 + Math.PI * 2 * easeOut(p); return [Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42]; }
  const L = R * 0.4;
  if (p < 0.5) { const q = easeOut(p / 0.5); return [-L + 2 * L * q, -L + 2 * L * q]; }
  const q = easeOut((p - 0.5) / 0.5); return [L - 2 * L * q, -L + 2 * L * q];
}

// 符號上隨機一點與往外的方向
function markPoint(mark, R, u) {
  if (mark === 'O') { const a = u * Math.PI * 2, r = R * 0.42; return [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
  const L = R * 0.4, s = u * 2 - 1;
  const second = Math.random() < 0.5;
  const x = second ? -s * L : s * L, y = s * L;
  const nx = second ? 0.707 : -0.707, ny = 0.707, side = Math.random() < 0.5 ? 1 : -1;
  return [x, y, nx * side, ny * side];
}

function edgeSpark(w, h) {
  const e = Math.floor(Math.random() * 4), u = Math.random();
  const x = e === 2 ? 0 : e === 3 ? w : u * w, y = e === 0 ? 0 : e === 1 ? h : u * h;
  const sp = (0.04 + Math.random() * 0.12) * h;
  const ix = e === 2 ? 1 : e === 3 ? -1 : 0, iy = e === 0 ? 1 : e === 1 ? -1 : 0;
  return { x, y, vx: ix * sp + (Math.random() - 0.5) * 0.03 * h, vy: iy * sp - 0.03 * h, life: 0, max: 0.8 + Math.random() * 0.8, r: (0.003 + Math.random() * 0.006) * h, white: Math.random() < 0.3 };
}

function drawSparks(ctx, list, dt, col, h, fade, drag = 0.6) {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    s.life += dt;
    if (s.life >= s.max) { list.splice(i, 1); continue; }
    const k = Math.exp(-drag * dt);
    s.vx *= k; s.vy *= k;
    s.x += s.vx * dt; s.y += s.vy * dt;
    const q = 1 - s.life / s.max;
    const tw = 0.6 + 0.4 * Math.sin(s.life * 40 + s.r * 1000);
    const a = q * tw * fade;
    const rr = s.r * (0.6 + 0.6 * q);
    const G = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rr * 3);
    G.addColorStop(0, s.white ? `rgba(255,255,255,${a})` : col(a));
    G.addColorStop(0.35, col(a * 0.5));
    G.addColorStop(1, col(0));
    ctx.fillStyle = G;
    ctx.fillRect(s.x - rr * 3, s.y - rr * 3, rr * 6, rr * 6);
  }
}
