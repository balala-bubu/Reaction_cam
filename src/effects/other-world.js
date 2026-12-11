// 效果：異世界之框（持續型，continuous: true）。觸發器見 detectors/finger-frame.js
//   charge  四個指尖圍成的四邊形裡面套另一種顏色：背景偏藍的冷色調，人（臉、手、身體，用人像遮罩 scene.core）變紅暖色；
//           邊框是白線；框跟著手指走。沒有遮罩（模型還沒好）時整框都是藍色。
//   cancel  手指捏起來／手放開：框留在最後的位置很快淡掉，邊框碎成螢光粒子往外飄散（0.9.16）。
//   fire    只有面板測試按鈕會走到，當成 cancel。
// assets.live.quad：四個角（乘畫面高度＝像素）。

// 背景：去掉原本的顏色再染成藍；人：染成紅（保留明暗，所以五官還看得清楚）
const LOOK_BG = 'grayscale(0.7) sepia(0.6) hue-rotate(180deg) saturate(2.2) contrast(0.95) brightness(1.02)';
const LOOK_PERSON = 'grayscale(0.4) sepia(0.8) hue-rotate(-40deg) saturate(3) contrast(1.05) brightness(1.05)';
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export default {
  name: 'otherWorld',
  continuous: true,
  needs: 'segmentation', // 0.9.15：框裡的人變紅，要人像遮罩
  description: '異世界之框：兩手四個指尖圍成的四邊形裡變成另一種色調（背景藍、人變紅），邊緣白線，框跟著手指；手指捏起來或手放開就淡掉',
  params: {
    look: '框內背景的濾鏡（CSS filter 字串），預設 偏藍冷色',
    lookPerson: '框內人身上的濾鏡（CSS filter 字串），預設 偏紅暖色',
    lineWidth: '白線粗細（畫面高度的幾倍），預設 0.005',
    fadeMs: '結束時框和顏色淡掉要多久，預設 280',
    cancelMs: '結束時螢光粒子散完要多久，預設 1200',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return o.cancelMs ?? 1200;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    const phase = assets.phase || 'charge';
    const q = assets.live?.quad;
    // 四個角平滑跟著手指；偵測比畫面慢，用速度往前預估一點點
    if (q && phase === 'charge') {
      const tgt = q.map((p) => [p[0] * h, p[1] * h]);
      if (q !== S.lq) {
        if (S.lq && now > S.lqt) {
          const k = 1000 / (now - S.lqt);
          S.v = tgt.map((p, i) => [(p[0] - S.lraw[i][0]) * k, (p[1] - S.lraw[i][1]) * k].map((v) => Math.max(-3 * h, Math.min(3 * h, v))));
        }
        S.lq = q; S.lqt = now; S.lraw = tgt;
      }
      const lead = Math.max(0, 0.08 - (now - S.lqt) / 1000);
      const goal = tgt.map((p, i) => [p[0] + (S.v?.[i][0] || 0) * lead, p[1] + (S.v?.[i][1] || 0) * lead]);
      if (!S.c) S.c = goal;
      else { const k = 1 - Math.exp(-dt * 28); S.c = S.c.map((p, i) => [p[0] + (goal[i][0] - p[0]) * k, p[1] + (goal[i][1] - p[1]) * k]); }
    }
    if (!S.c) return;
    // 結束時：框和顏色 fadeMs 內淡掉，同時邊框碎成螢光粒子散開（粒子活到 cancelMs）
    const alpha = phase === 'charge' ? clamp01(t / 150) : 1 - clamp01(t / (o.fadeMs ?? 280));
    const C = S.c;
    if (phase !== 'charge' && !S.burst) S.burst = makeBurst(C, h);
    if (alpha > 0) drawFrame(ctx, w, h, C, alpha, o, assets, S, now);
    if (S.burst) drawBurst(ctx, S.burst, t, h);
  },
};

function drawFrame(ctx, w, h, C, alpha, o, assets, S, now) {
    const path = () => { ctx.beginPath(); ctx.moveTo(C[0][0], C[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(C[i][0], C[i][1]); ctx.closePath(); };

    // 框內：同一個畫面套濾鏡（只處理框的範圍，省效能）
    if (!S.snap || S.snap.width !== w || S.snap.height !== h) { S.snap = new OffscreenCanvas(w, h); S.sctx = S.snap.getContext('2d'); }
    const xs = C.map((p) => p[0]), ys = C.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    const x1 = Math.min(w, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(h, Math.ceil(Math.max(...ys)) + 2);
    if (x1 - x0 < 2 || y1 - y0 < 2) return;
    S.sctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    S.sctx.drawImage(ctx.canvas, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);

    ctx.save();
    ctx.globalAlpha = alpha;
    path(); ctx.clip();
    ctx.filter = o.look || LOOK_BG;
    ctx.drawImage(S.snap, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    ctx.filter = 'none';
    // 人：另外套紅色濾鏡，只留遮罩裡的部分疊上去
    const scene = assets.scene;
    if (scene?.core && scene.hasMask(now)) {
      if (!S.pc || S.pc.width !== w || S.pc.height !== h) { S.pc = new OffscreenCanvas(w, h); S.pctx = S.pc.getContext('2d'); }
      const P = S.pctx, bw = x1 - x0, bh = y1 - y0;
      P.globalCompositeOperation = 'copy';
      P.filter = o.lookPerson || LOOK_PERSON;
      P.drawImage(S.snap, x0, y0, bw, bh, x0, y0, bw, bh);
      P.filter = 'none';
      P.globalCompositeOperation = 'destination-in';
      P.imageSmoothingEnabled = true;
      const sx = scene.core.width / w, sy = scene.core.height / h;
      P.drawImage(scene.core, x0 * sx, y0 * sy, bw * sx, bh * sy, x0, y0, bw, bh);
      P.globalCompositeOperation = 'source-over';
      ctx.drawImage(S.pc, x0, y0, bw, bh, x0, y0, bw, bh);
    }
    // 一層淡淡的冷色光，邊緣稍微亮（像另一個世界透出來的光）
    const cx = xs.reduce((s, v) => s + v, 0) / 4, cy = ys.reduce((s, v) => s + v, 0) / 4;
    const R = Math.max(x1 - x0, y1 - y0) * 0.7;
    const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    g.addColorStop(0, 'rgba(90,140,255,0.05)');
    g.addColorStop(1, 'rgba(210,230,255,0.22)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();

    // 白色邊框（微微發光）＋四個角的小白點
    const lw = Math.max(2, (o.lineWidth ?? 0.005) * h);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = lw * 3;
    path(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
    for (const p of C) { ctx.beginPath(); ctx.arc(p[0], p[1], lw * 1.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
}


// 螢光粒子：沿四條邊每隔一小段一顆（白、青、藍、粉紫），往框外和隨機方向飄散、慢下來、變小淡掉；框裡也撒一些紅／藍的
const GLOW = ['255,255,255', '60,255,255', '80,150,255', '255,80,255', '120,255,200'];
function makeBurst(C, h) {
  const cx = (C[0][0] + C[1][0] + C[2][0] + C[3][0]) / 4, cy = (C[0][1] + C[1][1] + C[2][1] + C[3][1]) / 4;
  const ps = [], step = Math.max(4, h * 0.012);
  const add = (x, y, out, col, big) => {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
    const a = Math.random() * Math.PI * 2, sp = h * (0.05 + Math.random() * 0.25);
    ps.push({ x, y, vx: (dx / d) * out * h + Math.cos(a) * sp, vy: (dy / d) * out * h + Math.sin(a) * sp - h * 0.04,
      r: h * (big ? 0.008 + Math.random() * 0.008 : 0.004 + Math.random() * 0.005), col, life: 650 + Math.random() * 550, tw: Math.random() * 6 });
  };
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) {
      const u = (k + Math.random()) / n;
      add(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 0.15 + Math.random() * 0.3, GLOW[(Math.random() * GLOW.length) | 0], Math.random() < 0.2);
    }
  }
  // 框裡：少量紅、藍的光點（異世界的顏色散掉）
  const m = Math.min(80, ps.length * 0.4);
  for (let k = 0; k < m; k++) {
    const u = Math.random(), v = Math.random();
    const top = [C[0][0] + (C[1][0] - C[0][0]) * u, C[0][1] + (C[1][1] - C[0][1]) * u];
    const bot = [C[3][0] + (C[2][0] - C[3][0]) * u, C[3][1] + (C[2][1] - C[3][1]) * u];
    add(top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v, 0.08, Math.random() < 0.5 ? '255,110,120' : '110,160,255', false);
  }
  return ps.slice(0, 400);
}

function drawBurst(ctx, ps, t, h) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const s = t / 1000, drag = 3.2, mv = (1 - Math.exp(-drag * s)) / drag; // 一開始快、後來慢下來
  for (const p of ps) {
    const k = t / p.life;
    if (k >= 1) continue;
    const x = p.x + p.vx * mv, y = p.y + p.vy * mv;
    const fade = (1 - k * k) * (0.75 + 0.25 * Math.sin(p.tw + t * 0.03)); // 閃爍
    const r = p.r * (1 - 0.5 * k);
    // 外面一圈柔光＋中間亮點
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, `rgba(${p.col},${0.85 * fade})`);
    g.addColorStop(0.4, `rgba(${p.col},${0.3 * fade})`);
    g.addColorStop(1, `rgba(${p.col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.9 * fade})`;
    ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
