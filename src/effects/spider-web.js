// 效果：蜘蛛絲（持續型，continuous: true）。觸發器見 detectors/spider-web.js
// 引擎階段：charge＝「蜘蛛模式」（第一發揮出去開始；手勢還比著就一直在，可以連發），
//           手勢放下超過 graceMs → cancel（不再射新的，畫面上的網照自己的時間淡掉）。
// 每一發（assets.live.shot，id 不同就是新的一發）：
//   0 ~ shootMs     絲從手的位置往揮的方向飛出去（微彎、尾端帶一點抖）
//   到達            落點「啪」地張開一張蜘蛛網（放射線＋一圈圈下垂的弧），略微回彈；飛過去的那條絲 0.15 秒內消失（0.9.4）
//   stayMs 之後     網在 fadeMs 內慢慢淡掉
// 往正前方（shot.forward，0.9.4）：沒有飛過去的絲，網從手的位置往鏡頭飛過來、由小變大「啪」地黏在鏡頭上（比較大）。
// 音效（0.9.4）：每一發射出去播「咻」、黏上去播「啪」，用引擎給的 assets.sfx（走 mixer.play）。
// 每張網的時間用畫面時鐘（assets.now）記，跟引擎階段無關，所以 cancel 時已經射出去的還是會完整淡掉。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x) => 1 - (1 - x) * (1 - x) * (1 - x);
const MAXWEBS = 12;

export default {
  name: 'spiderWeb',
  continuous: true,
  stackable: true, // 0.9.6：可以跟其他可疊加效果（蜘蛛絲、開槍、龜派氣功）同時在畫面上
  description: '蜘蛛絲：比蜘蛛人手勢揮一下，往揮的方向射出蜘蛛絲，落點張開蜘蛛網，停一下再慢慢淡掉；手勢比著可以一直連發',
  params: {
    shootMs: '絲飛出去要多久，預設 160',
    stayMs: '網停留多久才開始淡掉，預設 2000',
    fadeMs: '淡掉要多久，預設 1500',
    webSize: '網的大小（畫面高度的幾倍），預設 0.13',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    // cancel／fire：等最後一發淡完（最多一整發的長度）
    return (o.shootMs ?? 160) + (o.stayMs ?? 2000) + (o.fadeMs ?? 1500) + 100;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    S.webs ||= [];
    const shootMs = o.shootMs ?? 160, stayMs = o.stayMs ?? 2000, fadeMs = o.fadeMs ?? 1500;
    const life = shootMs + stayMs + fadeMs;
    const shot = assets.live?.shot;
    if (shot && shot.id !== S.lastId && (assets.phase || 'charge') === 'charge') {
      S.lastId = shot.id;
      S.webs.push(makeWeb(shot, w, h, now, o));
      assets.sfx?.(o.shootSound, o.fallbackShoot);
      if (S.webs.length > MAXWEBS) S.webs.shift();
    }
    S.webs = S.webs.filter((wb) => now - wb.born < life);
    for (const wb of S.webs) {
      if (!wb.stuck && now - wb.born >= shootMs) { wb.stuck = true; assets.sfx?.(o.stickSound, o.fallbackStick); }
      drawWeb(ctx, wb, now - wb.born, shootMs, stayMs, fadeMs, h);
    }
  },
};

// 決定落點：從手往揮的方向，飛到離畫面邊緣一段距離（網的大小約 3/4）的地方（太近就至少飛 0.25 個畫面高）
function makeWeb(shot, w, h, now, o) {
  const ox = shot.x * h, oy = shot.y * h;
  if (shot.forward) {
    const wb = makeWeb({ ...shot, forward: false, dx: 1, dy: 0 }, w, h, now, o);
    const R = wb.R * 2.2;
    wb.forward = true; wb.R = R;
    wb.tx = Math.min(w - R * 0.5, Math.max(R * 0.5, ox)); wb.ty = Math.min(h - R * 0.5, Math.max(R * 0.5, oy));
    return wb;
  }
  const dx = shot.dx, dy = shot.dy;
  const R = h * (o.webSize ?? 0.13) * (0.85 + Math.random() * 0.3);
  const m = Math.max(h * 0.08, R * 0.75); // 留邊：網不要被畫面切掉太多
  let L = Infinity;
  if (dx > 1e-3) L = Math.min(L, (w - m - ox) / dx);
  if (dx < -1e-3) L = Math.min(L, (m - ox) / dx);
  if (dy > 1e-3) L = Math.min(L, (h - m - oy) / dy);
  if (dy < -1e-3) L = Math.min(L, (m - oy) / dy);
  if (!isFinite(L)) L = h * 0.5;
  L = Math.max(h * 0.25, L);
  const tx = Math.min(w - m, Math.max(m, ox + dx * L)), ty = Math.min(h - m, Math.max(m, oy + dy * L));
  const n = 9 + Math.floor(Math.random() * 3);
  const base = Math.random() * Math.PI * 2;
  const spokes = [];
  for (let i = 0; i < n; i++) spokes.push({ a: base + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.35, len: 0.75 + Math.random() * 0.35 });
  const rings = [0.28, 0.5, 0.72, 0.92].map((r) => r * (0.92 + Math.random() * 0.16));
  // 絲稍微往下垂（重力）＋往一側彎一點
  const side = Math.random() < 0.5 ? -1 : 1;
  return { born: now, ox, oy, tx, ty, R, spokes, rings, sag: (0.04 + Math.random() * 0.05) * side, seed: Math.random() * 10 };
}

function stroke(ctx, path, width, alpha) {
  // 先描一層深色細邊（在亮背景上也看得到），再描白色
  ctx.strokeStyle = `rgba(30,30,40,${0.35 * alpha})`;
  ctx.lineWidth = width + 2.2;
  path(); ctx.stroke();
  ctx.strokeStyle = `rgba(250,250,255,${0.95 * alpha})`;
  ctx.lineWidth = width;
  path(); ctx.stroke();
}

function drawWeb(ctx, wb, age, shootMs, stayMs, fadeMs, h) {
  const alpha = age < shootMs + stayMs ? 1 : 1 - clamp01((age - shootMs - stayMs) / fadeMs);
  if (alpha <= 0) return;
  const fly = clamp01(age / shootMs);
  const { ox, oy, tx, ty } = wb;
  const len = Math.hypot(tx - ox, ty - oy) || 1;
  // 二次曲線的控制點：中點往垂直方向偏 sag，再往下垂一點
  const nx = -(ty - oy) / len, ny = (tx - ox) / len;
  const wobble = age < shootMs + 250 ? Math.sin(age / 28 + wb.seed) * (1 - clamp01((age - shootMs) / 250)) * 0.04 : 0;
  const cx = (ox + tx) / 2 + nx * len * (wb.sag + wobble), cy = (oy + ty) / 2 + ny * len * (wb.sag + wobble) + len * 0.03;
  const q = (s) => {
    const u = 1 - s;
    return [u * u * ox + 2 * u * s * cx + s * s * tx, u * u * oy + 2 * u * s * cy + s * s * ty];
  };
  const lw = Math.max(1.5, h * 0.0045);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 主絲（兩條並排的細絲，看起來比較像絲線）；黏上去後 150ms 內消失，只留網
  const end = easeOut(fly);
  const sa = wb.forward ? 0 : alpha * (1 - clamp01((age - shootMs) / 150));
  if (sa > 0) for (const off of [-0.6, 0.6]) {
    stroke(ctx, () => {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const s = (i / 24) * end;
        const [x, y] = q(s);
        const k = Math.sin(s * Math.PI) * lw * off;
        if (i === 0) ctx.moveTo(x + nx * k, y + ny * k); else ctx.lineTo(x + nx * k, y + ny * k);
      }
    }, lw * 0.7, sa);
  }
  // 飛行中：前端一個小亮點
  if (fly < 1 && !wb.forward) {
    const [hx, hy] = q(end);
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath(); ctx.arc(hx, hy, lw * 1.6, 0, Math.PI * 2); ctx.fill();
  }
  // 到達：張開蜘蛛網（120ms 張開、略微回彈）
  if (age >= shootMs || wb.forward) {
    const g = clamp01((age - shootMs) / 140);
    let pop = g < 1 ? easeOut(g) * 1.08 : 1 + 0.08 * Math.exp(-(age - shootMs - 140) / 90) * Math.cos((age - shootMs - 140) / 40);
    if (wb.forward && age < shootMs) pop = 0.15 + 0.85 * fly * fly; // 往鏡頭飛過來：由小變大（越近越快）
    const R = wb.R * pop;
    const P = (sp, r) => [tx + Math.cos(sp.a) * R * sp.len * r, ty + Math.sin(sp.a) * R * sp.len * r];
    // 放射線
    stroke(ctx, () => {
      ctx.beginPath();
      for (const sp of wb.spokes) { ctx.moveTo(tx, ty); const [x, y] = P(sp, 1); ctx.lineTo(x, y); }
    }, lw * 0.75, alpha);
    // 一圈圈的弧：相鄰兩條放射線之間連一段往中心下垂的弧
    stroke(ctx, () => {
      ctx.beginPath();
      const n = wb.spokes.length;
      for (const r of wb.rings) {
        for (let i = 0; i < n; i++) {
          const a = wb.spokes[i], b = wb.spokes[(i + 1) % n];
          const [x1, y1] = P(a, r), [x2, y2] = P(b, r);
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          const kx = tx + (mx - tx) * 0.82, ky = ty + (my - ty) * 0.82;
          ctx.moveTo(x1, y1); ctx.quadraticCurveTo(kx, ky, x2, y2);
        }
      }
    }, lw * 0.55, alpha);
    // 中心一小團
    ctx.fillStyle = `rgba(250,250,255,${0.9 * alpha})`;
    ctx.beginPath(); ctx.arc(tx, ty, lw * 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
