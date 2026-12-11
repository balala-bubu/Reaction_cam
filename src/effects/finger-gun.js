// 效果：手槍開槍（持續型，continuous: true）。觸發器見 detectors/finger-gun.js
// 引擎階段：charge＝「手槍模式」（第一槍開始；手勢還比著就一直在，可以連發），手勢放下超過 graceMs → cancel。
// 每一槍（assets.live.shot，id 不同就是新的一槍）：
//   0 ~ 90ms     槍口火光（在翹之前的槍口位置）（星形閃光＋光暈）＋整個畫面閃一下
//   0 ~ 450ms    火花往槍管方向噴出、散開、往下掉
//   0 ~ 900ms    槍口冒一縷白煙往上飄
//   40ms 起      翹之前指的地方留下彈孔（黑洞＋放射裂痕＋一圈圈碎裂），stayMs 之後在 fadeMs 內淡掉
// 音效：每一槍播「砰」（assets.sfx，走 mixer.play）。
// 時間用畫面時鐘（assets.now）記，所以 cancel 時已經留下的彈孔還是會完整淡掉。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const MAXSHOTS = 8;

export default {
  name: 'fingerGun',
  continuous: true,
  stackable: true, // 0.9.6：可以跟其他可疊加效果（蜘蛛絲、開槍、龜派氣功）同時在畫面上
  description: '手槍開槍：比手槍手勢往上一翹，槍口噴出火光與火花、冒煙，槍口前方留下彈孔，停一下再淡掉；手勢比著可以一直連發',
  params: {
    stayMs: '彈孔停留多久才開始淡掉，預設 3000',
    fadeMs: '彈孔淡掉要多久，預設 1000',
    holeSize: '彈孔大小（畫面高度的幾倍），預設 0.09',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return 40 + (o.stayMs ?? 3000) + (o.fadeMs ?? 1000) + 100;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    S.shots ||= [];
    const stayMs = o.stayMs ?? 3000, fadeMs = o.fadeMs ?? 1000;
    const life = Math.max(40 + stayMs + fadeMs, 900);
    const shot = assets.live?.shot;
    if (shot && shot.id !== S.lastId && (assets.phase || 'charge') === 'charge') {
      S.lastId = shot.id;
      S.shots.push(makeShot(shot, w, h, now, o));
      assets.sfx?.(o.shotSound, o.fallbackShot);
      if (S.shots.length > MAXSHOTS) S.shots.shift();
    }
    S.shots = S.shots.filter((s) => now - s.born < life);
    // 先畫彈孔（在最底），再畫煙、火花、火光
    for (const s of S.shots) drawHole(ctx, s, now - s.born, stayMs, fadeMs);
    for (const s of S.shots) drawBlast(ctx, s, now - s.born, w, h);
  },
};

function makeShot(shot, w, h, now, o) {
  const mx = shot.x * h, my = shot.y * h;           // 槍口
  const dx = shot.dx || 0, dy = shot.dy || -1;
  const fl = (shot.len || 0.12) * h;                 // 手指長
  const R = h * (o.holeSize ?? 0.09) * (0.85 + Math.random() * 0.3);
  // 彈孔：打在「翹之前指的地方」＝起始槍口再往前一點點（0.9.6；之前往前 1.3 指長，手指朝上時會跑到頭頂）
  const m = R * 0.6;
  const hx = Math.min(w - m, Math.max(m, mx + dx * fl * 0.35)), hy = Math.min(h - m, Math.max(m, my + dy * fl * 0.35));
  const cracks = [];
  const n = 7 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const len = R * (1.1 + Math.random() * 1.4);
    const pts = [[0, 0]];
    let x = 0, y = 0, aa = a;
    const seg = 4 + Math.floor(Math.random() * 3);
    for (let k = 1; k <= seg; k++) { aa += (Math.random() - 0.5) * 0.5; const l = len / seg; x += Math.cos(aa) * l; y += Math.sin(aa) * l; pts.push([x, y]); }
    cracks.push(pts);
  }
  const rings = [0.45, 0.8].map((r) => r * R * (0.9 + Math.random() * 0.2));
  const sparks = [];
  for (let i = 0; i < 26; i++) {
    const spread = (Math.random() - 0.5) * 1.6;
    const ca = Math.cos(spread), sa = Math.sin(spread);
    const sp = h * (0.6 + Math.random() * 1.4);      // 每秒幾個畫面高
    sparks.push({ vx: (dx * ca - dy * sa) * sp, vy: (dx * sa + dy * ca) * sp, life: 200 + Math.random() * 280, w: 1 + Math.random() * 1.8 });
  }
  const smoke = [];
  for (let i = 0; i < 6; i++) smoke.push({ d: Math.random() * 120, x: (Math.random() - 0.5) * fl * 0.3, r: fl * (0.12 + Math.random() * 0.12) });
  return { born: now, mx, my, dx, dy, fl, hx, hy, R, cracks, rings, sparks, smoke, rot: Math.random() * Math.PI };
}

function drawBlast(ctx, s, age, w, h) {
  const { mx, my, dx, dy, fl } = s;
  ctx.save();
  // 整個畫面閃一下
  if (age < 70) {
    ctx.fillStyle = `rgba(255,240,200,${0.22 * (1 - age / 70)})`;
    ctx.fillRect(0, 0, w, h);
  }
  // 白煙：從槍口往上飄、變大、變淡
  for (const p of s.smoke) {
    const a = age - p.d;
    if (a < 0 || a > 900) continue;
    const k = a / 900;
    const x = mx + p.x + dx * fl * 0.2 + Math.sin(a / 150 + p.d) * fl * 0.08;
    const y = my + dy * fl * 0.2 - k * fl * 1.2;
    const r = p.r * (1 + k * 2.5);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(235,235,235,${0.35 * (1 - k)})`);
    g.addColorStop(1, 'rgba(235,235,235,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  // 槍口火光：光暈＋往槍管方向拉長的星形
  if (age < 110) {
    const k = 1 - age / 110;
    const fx = mx + dx * fl * 0.35, fy = my + dy * fl * 0.35;
    const R = fl * (0.9 + 0.4 * Math.sin(age)) * (0.6 + 0.4 * k);
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R * 1.6);
    g.addColorStop(0, `rgba(255,255,230,${k})`);
    g.addColorStop(0.25, `rgba(255,210,90,${0.85 * k})`);
    g.addColorStop(0.6, `rgba(255,120,20,${0.45 * k})`);
    g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(fx, fy, R * 1.6, 0, Math.PI * 2); ctx.fill();
    // 星形尖刺（往前的最長）
    const base = Math.atan2(dy, dx);
    ctx.fillStyle = `rgba(255,230,140,${0.9 * k})`;
    ctx.beginPath();
    const N = 7;
    for (let i = 0; i <= N * 2; i++) {
      const a = base + (i / (N * 2)) * Math.PI * 2;
      const fwd = Math.max(0, Math.cos(a - base));
      const r = i % 2 === 0 ? R * (0.7 + 1.4 * fwd * fwd) : R * 0.22;
      const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  }
  // 火花：拉成短線，往前噴、慢下來、往下掉
  ctx.lineCap = 'round';
  for (const p of s.sparks) {
    if (age > p.life) continue;
    const tt = age / 1000, k = age / p.life;
    const drag = (1 - Math.exp(-tt * 6)) / 6;
    const x = mx + p.vx * drag, y = my + p.vy * drag + 0.9 * h * tt * tt;
    const vx = p.vx * Math.exp(-tt * 6), vy = p.vy * Math.exp(-tt * 6) + 1.8 * h * tt;
    const tail = 0.025;
    ctx.strokeStyle = `rgba(255,${Math.round(220 - 120 * k)},${Math.round(120 - 100 * k)},${1 - k})`;
    ctx.lineWidth = p.w * (h / 720) * 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - vx * tail, y - vy * tail); ctx.stroke();
  }
  ctx.restore();
}

function drawHole(ctx, s, age, stayMs, fadeMs) {
  const a0 = age - 40;
  if (a0 < 0) return;
  const alpha = a0 < stayMs ? 1 : 1 - clamp01((a0 - stayMs) / fadeMs);
  if (alpha <= 0) return;
  const grow = clamp01(a0 / 60);
  const { hx, hy, R } = s;
  const lw = Math.max(1, R * 0.035);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 裂痕：先描深色再描亮色（亮暗背景都看得到）
  const path = () => {
    ctx.beginPath();
    for (const c of s.cracks) {
      const n = Math.max(1, Math.ceil((c.length - 1) * grow));
      ctx.moveTo(c[0][0], c[0][1]);
      for (let i = 1; i <= n; i++) ctx.lineTo(c[i][0], c[i][1]);
    }
    for (const r of s.rings) {
      const rr = r * grow;
      for (let i = 0; i < 5; i++) { const st = s.rot + i * 1.3; ctx.moveTo(Math.cos(st) * rr, Math.sin(st) * rr); ctx.arc(0, 0, rr, st, st + 0.7); }
    }
  };
  ctx.strokeStyle = 'rgba(20,20,25,0.55)'; ctx.lineWidth = lw * 2.4; path(); ctx.stroke();
  ctx.strokeStyle = 'rgba(245,250,255,0.85)'; ctx.lineWidth = lw; path(); ctx.stroke();
  // 中間碎掉的白霧＋黑洞
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.42 * grow + 0.1);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.42 * grow + 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(10,10,12,0.95)';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = R * 0.13 * grow * (i % 2 ? 0.8 : 1.15);
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = lw * 0.8; ctx.stroke();
  ctx.restore();
}
