// 效果：瞬間移動（七龍珠）——線條往下刷、人變成一圈亮亮的輪廓，很快就不見；再做一次動作就閃回來（切換型效果）
//
// 三個階段（引擎管，跟響指消失一樣）：
//   out  整個畫面出現往下刷的細線；人往下拉長、變亮、淡掉，只剩一圈白色輪廓，輪廓也很快消失
//   gone 一直隱形：畫面上的人都用背景蓋掉
//   in   倒過來：線條＋輪廓先出現，人再從輪廓裡填回來
// 背景、人像遮罩都用 src/page/scene.js（跟響指消失共用；先在面板「拍背景」最乾淨）。

const STRIPS = 48; // 人往下拉長時切成幾條
const LINES = 70;  // 往下刷的線條數

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export default {
  name: 'teleport',
  toggle: true,
  needs: 'segmentation',
  description: '瞬間移動：線條往下刷、人變輪廓後快速消失（第一次觸發）／從輪廓閃回來（第二次觸發）',
  params: {
    outMs: '消失要多久，預設 700',
    inMs: '回來要多久，預設 600',
  },
  duration(o, phase) {
    return phase === 'in' ? (o.inMs ?? 600) : (o.outMs ?? 700) + 80;
  },

  draw(ctx, w, h, t, o, assets) {
    const { scene, phase } = assets;
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    if (!scene) return;
    if (phase === 'gone') { scene.drawEmpty(ctx, w, h, now); return; }
    if (S.w !== w || S.h !== h) setup(S, w, h, scene);

    // p：0 = 人完整、1 = 完全消失（回來時倒過來算）
    const p = phase === 'in' ? 1 - clamp01(t / (o.inMs ?? 600)) : clamp01(t / (o.outMs ?? 700));
    const personA = 1 - smooth(p, 0.1, 0.55);
    const stretch = smooth(p, 0.1, 0.65) * 0.22 * h;
    const flash = smooth(p, 0.0, 0.2) * (1 - smooth(p, 0.35, 0.6)) * 0.75;
    const outlineA = smooth(p, 0.03, 0.2) * (1 - smooth(p, 0.6, 0.9));
    const linesA = phase === 'in'
      ? smooth(t / (o.inMs ?? 600), 0, 0.08) * (1 - smooth(t / (o.inMs ?? 600), 0.7, 1))
      : smooth(p, 0, 0.08) * (1 - smooth(p, 0.82, 1));

    // 1. 留一份即時畫面，背景蓋掉人
    S.lctx.globalCompositeOperation = 'copy';
    S.lctx.drawImage(ctx.canvas, 0, 0);
    scene.drawEmpty(ctx, w, h, now);

    // 2. 人：用遮罩切出來 → 變亮 → 切成直條往下拉長、淡掉
    if (personA > 0.01 && scene.mask) {
      const P = S.pctx;
      P.globalCompositeOperation = 'copy';
      P.drawImage(S.live, 0, 0);
      P.globalCompositeOperation = 'destination-in';
      P.drawImage(scene.mask, 0, 0, w, h);
      if (flash > 0.01) {
        P.globalCompositeOperation = 'source-atop';
        P.fillStyle = `rgba(235,245,255,${flash})`;
        P.fillRect(0, 0, w, h);
      }
      P.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.globalAlpha = personA;
      const sw = w / STRIPS;
      for (let i = 0; i < STRIPS; i++) {
        const x = Math.floor(i * sw), ww = Math.ceil(sw) + 1;
        const dy = stretch * S.drop[i];
        ctx.drawImage(S.person, x, 0, ww, h, x, dy, ww, h + dy * 0.6);
      }
      ctx.restore();
    }

    // 3. 輪廓：遮罩的邊緣，白色微藍、會抖
    if (outlineA > 0.01 && scene.raw && scene.maskW) {
      edge(S, scene);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      const j = (Math.random() - 0.5) * 0.006 * w;
      ctx.globalAlpha = outlineA * 0.45;
      ctx.drawImage(S.edgeC, -0.004 * w + j, -0.004 * h, w * 1.008, h * 1.008); // 外圈光暈
      ctx.globalAlpha = outlineA;
      ctx.drawImage(S.edgeC, j, 0, w, h);
      ctx.restore();
    }

    // 4. 往下刷的線條（整個畫面，人附近比較密）
    if (linesA > 0.01) {
      ctx.save();
      const lw = Math.max(1, w / 900);
      for (let i = 0; i < LINES; i++) {
        const L = S.lines[i];
        const len = L.len * h;
        const y = ((t * L.speed * h * 0.001 + L.off * h) % (h + len)) - len;
        const a = linesA * L.a;
        // 淡淡的整條細線
        ctx.fillStyle = L.dark ? `rgba(40,40,45,${a * 0.25})` : `rgba(255,255,255,${a * 0.3})`;
        ctx.fillRect(L.x * w, 0, lw * L.wd, h);
        // 往下刷的亮段：上面淡、下面亮
        const g = ctx.createLinearGradient(0, y, 0, y + len);
        const c = L.dark ? '40,40,45' : '255,255,255';
        g.addColorStop(0, `rgba(${c},0)`);
        g.addColorStop(1, `rgba(${c},${a})`);
        ctx.fillStyle = g;
        ctx.fillRect(L.x * w, y, lw * L.wd, len);
      }
      ctx.restore();
    }
  },
};

function setup(S, w, h, scene) {
  S.w = w; S.h = h;
  const mk = (W, H) => { const c = new OffscreenCanvas(W, H); return [c, c.getContext('2d')]; };
  [S.live, S.lctx] = mk(w, h);
  [S.person, S.pctx] = mk(w, h);
  S.drop = Float32Array.from({ length: STRIPS }, () => 0.3 + Math.random() * 0.7);
  // 人大概在哪（左右範圍），一半的線條放在人附近
  let x0 = 0.25, x1 = 0.75;
  const d = scene.raw, mw = scene.maskW, mh = scene.maskH;
  if (d && mw) {
    let lo = mw, hi = -1;
    for (let y = 0; y < mh; y += 2) for (let x = 0; x < mw; x += 2) if (d[y * mw + x] > 128) { if (x < lo) lo = x; if (x > hi) hi = x; }
    if (hi > lo) { x0 = lo / mw; x1 = hi / mw; }
  }
  S.lines = Array.from({ length: LINES }, (_, i) => ({
    x: i % 2 ? x0 + Math.random() * (x1 - x0) : Math.random(),
    wd: Math.random() < 0.7 ? 1 : 2,
    len: 0.25 + Math.random() * 0.6,
    speed: 2.5 + Math.random() * 3,  // 每秒幾個畫面高
    off: Math.random() * 1.5,
    a: 0.35 + Math.random() * 0.55,
    dark: Math.random() < 0.15,
  }));
}

// 把遮罩邊緣畫成一張小圖（遮罩解析度，約 384 寬）
function edge(S, scene) {
  const d = scene.raw, mw = scene.maskW, mh = scene.maskH;
  if (!S.edgeC || S.edgeC.width !== mw || S.edgeC.height !== mh) {
    S.edgeC = new OffscreenCanvas(mw, mh);
    S.ectx = S.edgeC.getContext('2d');
    S.eimg = new ImageData(mw, mh);
  }
  const o = S.eimg.data;
  o.fill(0);
  for (let y = 1; y < mh - 1; y++) {
    const r = y * mw;
    for (let x = 1; x < mw - 1; x++) {
      const i = r + x;
      if (d[i] <= 128) continue;
      if (d[i - 1] > 128 && d[i + 1] > 128 && d[i - mw] > 128 && d[i + mw] > 128) continue;
      const k = i * 4;
      o[k] = 225; o[k + 1] = 240; o[k + 2] = 255; o[k + 3] = 255;
    }
  }
  S.ectx.putImageData(S.eimg, 0, 0);
}
