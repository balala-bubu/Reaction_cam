// 效果：化成灰消失 → 隱形 → 再彈一次從灰聚回來（切換型效果）
//
// 三個階段（引擎管）：
//   out  身體從一側開始變灰、碎成粒子被風吹走，露出後面的背景
//   gone 一直隱形：畫面上的人都用背景蓋掉（房間其他地方還是即時畫面）
//   in   粒子倒著飛回來，一格一格拼回身體
//
// 做法：把畫面切成約 120 欄的格子，每格有一個「碎掉的時間」（從一側掃過去＋雜訊，看起來才會一塊一塊崩）。
// 還沒碎的格子顯示即時的你（所以碎到一半你還在動）；碎掉的格子用背景補，並在那格噴出 3 顆粒子。
// 粒子的位置是時間的公式（不用一步步模擬），所以「回來」只要把時間倒過來算。
// 需要：assets.scene（src/page/scene.js：人像遮罩＋背景）、assets.state（每次觸發一份）、assets.phase。

const GW = 120;      // 格子欄數
const K = 3;         // 每格幾顆粒子
const ASH = [62, 54, 48];

export default {
  name: 'dust',
  toggle: true,           // 切換型：第一次觸發消失、第二次觸發回來
  needs: 'segmentation',  // 要人像遮罩
  description: '化成灰消失（第一次觸發）／從灰聚回來（第二次觸發）；中間一直隱形',
  params: {
    spreadMs: '從開始碎到全身碎完要多久，預設 2000',
    backMs: '回來時從開始聚到拼完要多久，預設 1600',
    wind: '粒子被吹走的力道 0.5~2，預設 1',
  },
  duration(o, phase) {
    // 消失：等 0.2 秒 + 碎完 + 最後一批粒子飄完（最長 1.8 秒）；回來：飛 1.2 秒 + 拼完 + 褪色 0.5 秒
    return phase === 'in' ? 1200 + (o.backMs ?? 1600) + 600 : 200 + (o.spreadMs ?? 2000) + 1800 + 200;
  },

  draw(ctx, w, h, t, o, assets) {
    const { scene, phase } = assets;
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    if (!scene) return;
    if (phase === 'gone') { scene.drawEmpty(ctx, w, h, now); return; }
    if (S.w !== w || S.h !== h || S.phase !== phase) setup(S, w, h, o, phase);

    const { gh, n } = S;
    // 1. 取樣：每一格的平均顏色（剛好就是縮成格子大小的畫面）＋留一份即時畫面
    S.sctx.drawImage(ctx.canvas, 0, 0, GW, gh);
    const col = S.sctx.getImageData(0, 0, GW, gh).data;
    S.lctx.globalCompositeOperation = 'copy';
    S.lctx.drawImage(ctx.canvas, 0, 0);

    // 2. 每一格：還在不在、變灰多少；需要的話記下粒子的顏色
    const alive = S.alive.data, tint = S.tint.data;
    const out = phase === 'out';
    for (let c = 0; c < n; c++) {
      const T = S.time[c];
      let a, tn;
      if (out) {
        a = t < T ? 255 : 0;
        tn = t < T ? clamp01((t - (T - 450)) / 450) * 0.85 : 0;
        if (!S.spawned[c] && t >= T) {
          S.spawned[c] = 1;
          const u = ((c % GW) + 0.5) / GW, v = (((c / GW) | 0) + 0.5) / gh;
          S.isP[c] = scene.personAt(u, v) > 0.5 ? 1 : 0;
          S.cr[c] = col[c * 4]; S.cg[c] = col[c * 4 + 1]; S.cb[c] = col[c * 4 + 2];
        }
      } else {
        a = t >= T ? 255 : 0;
        tn = t >= T ? (1 - clamp01((t - T) / 500)) * 0.85 : 0;
        const u = ((c % GW) + 0.5) / GW, v = (((c / GW) | 0) + 0.5) / gh;
        S.isP[c] = scene.personAt(u, v) > 0.5 ? 1 : 0;
        S.cr[c] = col[c * 4]; S.cg[c] = col[c * 4 + 1]; S.cb[c] = col[c * 4 + 2];
      }
      alive[c * 4 + 3] = a;
      tint[c * 4] = ASH[0]; tint[c * 4 + 1] = ASH[1]; tint[c * 4 + 2] = ASH[2]; tint[c * 4 + 3] = tn * 255;
    }
    S.actx.putImageData(S.alive, 0, 0);
    S.tictx.putImageData(S.tint, 0, 0);

    // 3. 先把人蓋掉（背景補上），再把「還沒碎的你」畫回去
    scene.drawEmpty(ctx, w, h, now);
    const P = S.pctx;
    P.globalCompositeOperation = 'copy';
    P.drawImage(S.live, 0, 0);
    if (scene.mask) {
      P.globalCompositeOperation = 'destination-in';
      P.imageSmoothingEnabled = true;
      P.drawImage(scene.mask, 0, 0, w, h);
    }
    P.globalCompositeOperation = 'destination-in';
    P.imageSmoothingEnabled = false; // 格子邊緣保持一格一格的（像碎掉）
    P.drawImage(S.aliveC, 0, 0, w, h);
    P.globalCompositeOperation = 'source-over';
    P.imageSmoothingEnabled = true;
    ctx.drawImage(S.person, 0, 0);
    // 變灰：只染在人身上（用沒擴大的遮罩），不會在人旁邊出現灰框
    if (scene.core) {
      const L = S.lctx;
      L.globalCompositeOperation = 'copy';
      L.drawImage(S.tintC, 0, 0, w, h);
      L.globalCompositeOperation = 'destination-in';
      L.drawImage(scene.core, 0, 0, w, h);
      L.globalCompositeOperation = 'source-over';
      ctx.drawImage(S.live, 0, 0);
    }

    // 4. 粒子（畫在半解析度的像素圖上，再放大蓋上去）
    // 迴圈裡只用區域變數（每幀上萬次，存取物件屬性會慢很多）
    const pw = S.pw, ph = S.ph, pd = S.pimg.data;
    pd.fill(0);
    let drawn = 0;
    const sx = pw / w, sy = ph / h, wind = o.wind ?? 1;
    const ax = 0.5 * S.ax * wind, ay = 0.5 * S.ay * wind;
    const { isP, spawned, cx: CX, cy: CY, time: TM, life: LF, jit: JT, ox: OX, oy: OY, vx: VX, vy: VY, amp: AM, fq: FQ, phs: PH, sz: SZ, cr: CR, cg: CG, cb: CB } = S;
    const A0 = ASH[0], A1 = ASH[1], A2 = ASH[2];
    for (let c = 0; c < n; c++) {
      if (!isP[c] || (out && !spawned[c])) continue;
      const cx = CX[c], cy = CY[c], T = TM[c], R = CR[c], G = CG[c], B = CB[c];
      for (let k = 0; k < K; k++) {
        const p = c * K + k;
        const life = LF[p];
        const age = (out ? t - T - JT[p] : T - t - JT[p]) * 0.001;
        if (age <= 0 || age >= life) continue;
        const f = age / life;
        const a2 = age * age, ph0 = FQ[p] * age + PH[p];
        const x = cx + OX[p] + VX[p] * age + ax * a2 + AM[p] * Math.sin(ph0);
        const y = cy + OY[p] + VY[p] * age + ay * a2 + AM[p] * 0.6 * Math.cos(ph0 * 1.3);
        const px = (x * sx) | 0, py = (y * sy) | 0;
        if (px < 0 || py < 0 || px >= pw - 1 || py >= ph - 1) continue;
        const g1 = 1 - f;
        const al = g1 * Math.sqrt(g1) * 255; // 約等於 (1-f)^1.5：慢慢淡掉
        const m = f > 0.75 ? 1 : 0.55 + f * 0.6; // 越飄越接近灰燼色
        const r = R + (A0 - R) * m, g = G + (A1 - G) * m, b = B + (A2 - B) * m;
        drawn++;
        let i = (py * pw + px) * 4;
        pd[i] = r; pd[i + 1] = g; pd[i + 2] = b; pd[i + 3] = al;
        if (SZ[p] === 2) {
          pd[i + 4] = r; pd[i + 5] = g; pd[i + 6] = b; pd[i + 7] = al;
          i += pw * 4;
          pd[i] = r; pd[i + 1] = g; pd[i + 2] = b; pd[i + 3] = al;
          pd[i + 4] = r; pd[i + 5] = g; pd[i + 6] = b; pd[i + 7] = al;
        }
      }
    }
    S.drawn = drawn; S.lastT = t;
    S.ptctx.putImageData(S.pimg, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(S.pcanvas, 0, 0, w, h);
    ctx.restore();
  },
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function setup(S, w, h, o, phase) {
  const keepDir = S.dir;
  S.w = w; S.h = h; S.phase = phase;
  const gh = Math.max(1, Math.round((GW * h) / w));
  const n = GW * gh;
  S.gh = gh; S.n = n;
  const cw = w / GW, ch = h / gh;
  const mk = (W, H) => { const c = new OffscreenCanvas(W, H); return [c, c.getContext('2d', { willReadFrequently: W === GW })]; };
  [S.sampler, S.sctx] = mk(GW, gh);
  [S.live, S.lctx] = mk(w, h);
  [S.person, S.pctx] = mk(w, h);
  [S.aliveC, S.actx] = mk(GW, gh);
  [S.tintC, S.tictx] = mk(GW, gh);
  S.alive = new ImageData(GW, gh);
  for (let i = 0; i < n; i++) S.alive.data[i * 4] = S.alive.data[i * 4 + 1] = S.alive.data[i * 4 + 2] = 255;
  S.tint = new ImageData(GW, gh);
  S.pw = w >> 1; S.ph = h >> 1;
  [S.pcanvas, S.ptctx] = mk(S.pw, S.ph);
  S.pimg = new ImageData(S.pw, S.ph);

  // 從哪一邊開始碎：隨機左右（回來時用同一個方向，粒子從飄走的那邊飛回來）
  S.dir = keepDir ?? (Math.random() < 0.5 ? 1 : -1);
  const dir = S.dir;
  // 平滑雜訊：粗格子亂數 + 雙線性插值
  const NX = 9, NY = 6, noise = Array.from({ length: NX * NY }, Math.random);
  const nz = (u, v) => {
    const x = u * (NX - 1), y = v * (NY - 1), x0 = Math.min(NX - 2, x | 0), y0 = Math.min(NY - 2, y | 0), fx = x - x0, fy = y - y0;
    const a = noise[y0 * NX + x0], b = noise[y0 * NX + x0 + 1], c = noise[(y0 + 1) * NX + x0], d = noise[(y0 + 1) * NX + x0 + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  const order = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let c = 0; c < n; c++) {
    const u = ((c % GW) + 0.5) / GW, v = (((c / GW) | 0) + 0.5) / gh;
    const side = dir > 0 ? u : 1 - u;
    order[c] = 0.6 * side + 0.32 * nz(u, v) + 0.08 * Math.random();
    lo = Math.min(lo, order[c]); hi = Math.max(hi, order[c]);
  }
  S.time = new Float32Array(n);
  const spread = phase === 'in' ? (o.backMs ?? 1600) : (o.spreadMs ?? 2000);
  for (let c = 0; c < n; c++) {
    const q = (order[c] - lo) / (hi - lo || 1);
    // 消失：先碎 q 小的；回來：倒過來（最後碎的最先回來），再加一點等待讓粒子有時間飛回來
    // 回來：先讓粒子飛 1.2 秒，再一格一格落地
    S.time[c] = phase === 'in' ? 1200 + spread * (1 - q) : 200 + spread * q;
  }

  S.cx = new Float32Array(n); S.cy = new Float32Array(n);
  for (let c = 0; c < n; c++) { S.cx[c] = ((c % GW) + 0.5) * cw; S.cy[c] = (((c / GW) | 0) + 0.5) * ch; }
  S.spawned = new Uint8Array(n); S.isP = new Uint8Array(n);
  S.cr = new Float32Array(n); S.cg = new Float32Array(n); S.cb = new Float32Array(n);
  const m = n * K;
  const R = (a, b) => a + Math.random() * (b - a);
  S.ox = new Float32Array(m); S.oy = new Float32Array(m); S.vx = new Float32Array(m); S.vy = new Float32Array(m);
  S.amp = new Float32Array(m); S.fq = new Float32Array(m); S.phs = new Float32Array(m);
  S.life = new Float32Array(m); S.jit = new Float32Array(m); S.sz = new Uint8Array(m);
  for (let p = 0; p < m; p++) {
    S.ox[p] = R(-0.5, 0.5) * cw; S.oy[p] = R(-0.5, 0.5) * ch;
    S.vx[p] = dir * R(0.03, 0.22) * h; S.vy[p] = -R(0.02, 0.14) * h;
    S.amp[p] = R(0.005, 0.03) * h; S.fq[p] = R(2, 6); S.phs[p] = R(0, 6.28);
    S.life[p] = R(0.9, 1.8); S.jit[p] = R(0, 160); S.sz[p] = Math.random() < 0.35 ? 2 : 1;
  }
  S.ax = dir * 0.14 * h; S.ay = -0.06 * h;
}
