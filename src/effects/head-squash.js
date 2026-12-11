// 效果：敲頭 → 頭被壓扁（持續型 continuous；觸發器 headBonk 成立後分數維持 latch 毫秒）
// 做法：跟三檔一樣「變形畫面本身」，不剪貼（剪貼會像貼紙）。
//   頭那一塊用網格變形：頭頂往下壓、左右撐寬；脖子以下、離頭遠的地方不動，邊緣接回原畫面。
//   垂直方向是分段線性的對應（一定單調，不會摺疊），水平方向一樣；兩個方向各自乘上平滑的權重。
// 時間軸（效果自己的時鐘，從敲到那一下算）：
//   0～90ms     「咚」：一下子壓扁（sy 0.52），敲擊點冒出漫畫星芒＋速度線
//   壓扁中      頭頂慢慢鼓出一個腫包（局部鼓起），頭上繞著小星星，頭輕輕抖
//   squashMs 後 「啵～」像彈簧彈回來，先拉長一點再晃回原狀
// 臉的位置：assets.live.head（觸發器每次偵測更新），座標乘畫面高度＝像素。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const INK = '#15171b';

export default {
  name: 'headSquash',
  continuous: true,
  description: '敲頭 → 頭被壓扁：頭頂往下壓、左右撐寬，冒出腫包和繞圈的星星，過一下像彈簧一樣彈回來',
  params: {
    squash: '壓扁到原本高度的幾倍，預設 0.52',
    squashMs: '壓扁維持多久才彈回來（毫秒），預設 1500',
    bump: '腫包大小 0～1.5，預設 1（0＝不要腫包）',
    cancelMs: '結束時星星淡掉要多久，預設 250',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return o.cancelMs ?? 250;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? (now - S.last) / 1000 : 1 / 30);
    S.last = now;
    S.t0 ??= now;
    const T = now - S.t0;
    const hd = assets.live?.head;
    if (hd) {
      const tgt = { tx: hd.top[0] * h, ty: hd.top[1] * h, cx: hd.chin[0] * h, cy: hd.chin[1] * h, lx: hd.l[0] * h, rx: hd.r[0] * h };
      if (!S.f) S.f = tgt;
      else { const k = 1 - Math.exp(-dt * 14); for (const key in tgt) S.f[key] += (tgt[key] - S.f[key]) * k; }
    }
    if (!S.f) return;
    if (!S.snap || S.snap.width !== w || S.snap.height !== h) { S.snap = new OffscreenCanvas(w, h); S.sctx = S.snap.getContext('2d'); }
    S.sctx.drawImage(ctx.canvas, 0, 0);

    const F = S.f;
    const fh = Math.hypot(F.tx - F.cx, F.ty - F.cy) || h * 0.3;
    const hw = Math.max(Math.abs(F.rx - F.lx) / 2, fh * 0.35);
    const cx = (F.lx + F.rx) / 2;
    const topY = F.ty - fh * 0.28;               // 頭頂（額頭點再往上一點，含頭髮）
    const neckY = F.cy + fh * 0.12;              // 脖子：這以下不動

    // 壓扁程度（1＝原本）
    const sq = o.squash ?? 0.52, hold = o.squashMs ?? 1500;
    let sy;
    if (T < 90) sy = 1 - (1 - sq) * smooth(T / 90) * 1.08;
    else if (T < hold) sy = sq + 0.025 * Math.sin(T / 55) * Math.exp(-(T - 90) / 400) + 0.01 * Math.sin(T / 160);
    else {
      const u = T - hold; sy = 1 - (1 - sq) * Math.exp(-u / 140) * Math.cos(u / 55);
      if (!S.boing) { S.boing = true; assets.sfx?.('soundBack', 'boing'); } // 彈回來「啵～」
    }
    const fadeOut = assets.phase === 'cancel' ? 1 - clamp01(t / (o.cancelMs ?? 250)) : 1;
    const sx = 1 + (1 / Math.max(0.3, sy) - 1) * 0.55; // 壓扁就變寬（拉長就變窄）

    if (Math.abs(sy - 1) > 0.004) squashWarp(ctx, S.snap, w, h, cx, topY, neckY, hw, fh, sy, sx);

    // 壓扁後頭頂的位置
    const newTop = neckY - (neckY - topY) * sy;
    // 腫包：頭頂鼓起一塊（敲完 0.1 秒開始長，彈回去時消掉）
    const bumpK = (o.bump ?? 1) * smooth((T - 100) / 350) * (T > hold ? Math.exp(-(T - hold) / 200) : 1);
    if (bumpK > 0.02) {
      S.sctx.drawImage(ctx.canvas, 0, 0);
      bulge(ctx, S.snap, cx + hw * 0.15, newTop + fh * 0.12, fh * 0.32, 1 + 0.9 * bumpK);
    }

    // 敲到那一下：漫畫星芒＋速度線
    if (T < 260) impact(ctx, cx, newTop, fh, T / 260);
    // 繞圈的星星
    const starA = fadeOut * smooth((T - 60) / 200) * (T > hold + 500 ? 1 - smooth((T - hold - 500) / 400) : 1);
    if (starA > 0.01) stars(ctx, cx, newTop - fh * 0.08, hw * 1.25, fh * 0.13, T, fh, starA);
  },
};

// 分段線性：把 [a0, a1] 對到 [b0, b1]（目標 → 來源）
const lin = (v, a0, a1, b0, b1) => b0 + ((v - a0) / (a1 - a0 || 1)) * (b1 - b0);

function squashWarp(ctx, img, w, h, cx, topY, neckY, hw, fh, sy, sx) {
  // 變形範圍：左右各 2.2 個半臉寬，上面到頭頂再上去 0.9 臉長，下面到脖子
  const X0 = Math.max(0, cx - hw * 2.4), X1 = Math.min(w, cx + hw * 2.4);
  const Y0 = Math.max(0, topY - fh * 0.9), Y1 = Math.min(h, neckY);
  if (X1 - X0 < 4 || Y1 - Y0 < 4) return;
  // 垂直：頭（topY→neckY）的內容放在 newTop→neckY；頭上面的背景（Y0→topY）放在 Y0→newTop
  const newTop = Math.max(Y0 + 2, neckY - (neckY - topY) * sy);
  const fy = (y) => (y < newTop ? lin(y, Y0, newTop, Y0, topY) : lin(y, newTop, neckY, topY, neckY));
  // 水平：頭（cx±hw）的內容放在 cx±hw·sx
  const hx = Math.min(hw * sx, (X1 - X0) / 2 - 2);
  const fx = (x) => {
    if (x < cx - hx) return lin(x, X0, cx - hx, X0, cx - hw);
    if (x > cx + hx) return lin(x, cx + hx, X1, cx + hw, X1);
    return lin(x, cx - hx, cx + hx, cx - hw, cx + hw);
  };
  // 權重：垂直變形離頭越遠越弱（左右），水平變形只在頭的高度（上下）
  const wX = (x) => 1 - smooth((Math.abs(x - cx) - hw * 1.3) / (hw * 1.0));
  const wY = (y) => smooth((y - Y0) / Math.max(1, newTop - Y0) * 1.4) * (1 - smooth((y - (neckY - (neckY - newTop) * 0.15)) / Math.max(1, (neckY - newTop) * 0.15)));
  const NX = 18, NY = 16;
  const D = [], Sv = [];
  for (let j = 0; j <= NY; j++) {
    const rd = [], rs = [];
    for (let i = 0; i <= NX; i++) {
      const x = X0 + ((X1 - X0) * i) / NX, y = Y0 + ((Y1 - Y0) * j) / NY;
      const edge = i === 0 || i === NX || j === 0 || j === NY;
      const syy = edge ? y : y + wX(x) * (fy(y) - y);
      const sxx = edge ? x : x + wY(y) * (fx(x) - x);
      rd.push([x, y]); rs.push([sxx, syy]);
    }
    D.push(rd); Sv.push(rs);
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    tri(ctx, img, Sv[j][i], Sv[j][i + 1], Sv[j + 1][i + 1], D[j][i], D[j][i + 1], D[j + 1][i + 1]);
    tri(ctx, img, Sv[j][i], Sv[j + 1][i + 1], Sv[j + 1][i], D[j][i], D[j + 1][i + 1], D[j + 1][i]);
  }
}

// 局部鼓起（跟三檔同一招，小一點）：中心放大 m 倍，邊緣接回原畫面
const NR = 6, NA = 20;
function bulge(ctx, img, cx, cy, R, m) {
  const inv = 1 / m;
  const src = (rd) => { const u = rd / R; return rd * (inv + (1 - inv) * u * u * u * u); };
  const D = [], Sv = [];
  for (let i = 0; i <= NR; i++) {
    const rd = [], rs = [];
    for (let j = 0; j < NA; j++) {
      const r = (R * i) / NR, q = src(r), a = (j / NA) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      rd.push([cx + c * r, cy + s * r]); rs.push([cx + c * q, cy + s * q]);
    }
    D.push(rd); Sv.push(rs);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const j2 = (j + 1) % NA;
    if (i === 0) tri(ctx, img, Sv[0][0], Sv[1][j], Sv[1][j2], D[0][0], D[1][j], D[1][j2]);
    else {
      tri(ctx, img, Sv[i][j], Sv[i + 1][j], Sv[i + 1][j2], D[i][j], D[i + 1][j], D[i + 1][j2]);
      tri(ctx, img, Sv[i][j], Sv[i + 1][j2], Sv[i][j2], D[i][j], D[i + 1][j2], D[i][j2]);
    }
  }
}

// 把來源三角形仿射貼到目標三角形；目標往外擴 0.7 像素避免細縫
function tri(ctx, img, s0, s1, s2, d0, d1, d2) {
  const gx = (d0[0] + d1[0] + d2[0]) / 3, gy = (d0[1] + d1[1] + d2[1]) / 3;
  const ex = (p) => { const dx = p[0] - gx, dy = p[1] - gy, l = Math.hypot(dx, dy) || 1; return [p[0] + (dx / l) * 0.7, p[1] + (dy / l) * 0.7]; };
  const e0 = ex(d0), e1 = ex(d1), e2 = ex(d2);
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
  const sx = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 2)), sy = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 2));
  const sw = Math.min(img.width, Math.ceil(Math.max(x0, x1, x2) + 2)) - sx, sh = Math.min(img.height, Math.ceil(Math.max(y0, y1, y2) + 2)) - sy;
  if (sw > 0 && sh > 0) ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}

// 漫畫星芒（白底黑框鋸齒）＋往外的速度線
function impact(ctx, x, y, fh, p) {
  const a = 1 - smooth((p - 0.55) / 0.45);
  const R = fh * (0.35 + 0.25 * smooth(p / 0.3));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.beginPath();
  const N = 12;
  for (let i = 0; i <= N * 2; i++) {
    const ang = (i / (N * 2)) * Math.PI * 2 + 0.2;
    const r = i % 2 ? R * 0.45 : R * (0.85 + 0.15 * Math.sin(i * 7.3));
    const px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r * 0.6;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff8c8'; ctx.fill();
  ctx.lineWidth = Math.max(2, fh * 0.02); ctx.strokeStyle = INK; ctx.stroke();
  // 速度線
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const ang = Math.PI + (i / 9) * Math.PI;
    const r0 = R * (0.9 + 0.5 * p), r1 = r0 + fh * (0.25 + 0.1 * Math.sin(i * 3.1));
    ctx.lineWidth = Math.max(1.5, fh * 0.014);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0 * 0.7);
    ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1 * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

// 頭上繞圈的小星星：後半圈小、暗，前半圈大、亮
function stars(ctx, cx, cy, rx, ry, T, fh, A) {
  ctx.save();
  const N = 5;
  for (let k = 0; k < N; k++) {
    const ang = T / 260 + (k / N) * Math.PI * 2;
    const front = (Math.sin(ang) + 1) / 2;
    const x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
    const r = fh * (0.06 + 0.035 * front);
    ctx.globalAlpha = A * (0.55 + 0.45 * front);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2 + T / 400;
      const rr = i % 2 ? r * 0.45 : r;
      i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd83a'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, fh * 0.012); ctx.strokeStyle = INK; ctx.stroke();
  }
  ctx.restore();
}
