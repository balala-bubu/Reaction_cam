// 效果：放煙火（雙手比 YA）
// 煙火本體是 00GameDevs 的「煙花綻放 Fireworks Bloom」（Three.js，MIT，vendor/fireworks-bloom.js，授權文字保留在檔案開頭）。
// 跟雷神之鎚一樣：WebGL 畫在 OffscreenCanvas（黑底＋自帶的發光後製），再用 lighter 疊回畫面（黑色＝不加光）。
// 融進畫面：整個畫面慢慢變成夜晚（偏藍壓暗）、把煙火縮成很小的圖再放大鋪滿＝煙火的顏色照亮人和房間，綻放時一閃一閃。
// 有人像遮罩時煙火放在人的後面（天空裡），人用遮罩切出來蓋回最上面（也一樣變暗＋被煙火照亮）；沒遮罩時直接疊在上面。
// 渲染器與煙火物件模組共用一份（第一次觸發要編譯著色器，之後重播用 setTime，不再重建）。
import * as THREE from 'three';
import createVFX from './vendor/fireworks-bloom.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const SHOW_MS = 5000;
const FOV = 21; // 16:9 時的垂直視角：地面在畫面下緣外，最高的煙火在上面四分之一
let R = null;

function setup() {
  if (R) return R;
  const canvas = new OffscreenCanvas(16, 9);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  // 地面放在畫面最下緣外一點：煙火從畫面底部升空，在你頭頂和兩旁綻放
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 400);
  camera.position.set(0, 16, 83);
  camera.lookAt(0, 16, -3);
  const fx = createVFX({ quality: 'medium', groundY: -3, glowIntensity: 0.6, burstSize: 0.9 });
  scene.add(fx.group);
  R = { canvas, renderer, scene, camera, fx, key: '' };
  return R;
}

export default {
  name: 'fireworks',
  needs: 'segmentation',
  description: '放煙火：畫面變成夜晚，從畫面底部升空一整場 5 秒的煙火秀（菊花、垂柳、星塵、二次爆裂），煙火在你後面的天空綻放，顏色照亮人和房間',
  params: {
    count: '煙火數量 4～36，預設 18（越多越熱鬧也越吃效能）',
    night: '畫面變暗的程度 0～1，預設 0.8',
    light: '煙火照亮畫面的強度 0～2，預設 1',
    res: '煙火渲染寬度（像素），預設 960（電腦慢可以調低）',
  },
  duration: () => SHOW_MS + 700,

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const r = setup();
    const count = Math.round(Math.max(4, Math.min(36, o.count ?? 18)));
    const key = `${count}`;
    if (r.key !== key) { r.fx.setOptions({ fireworkCount: count }); r.key = key; }

    // 渲染尺寸（寬最多 res）；畫面比較窄（直的）時加大垂直視角，左右的煙火才不會被切掉
    const rw = Math.max(160, Math.min(w, o.res ?? 960)) | 0, rh = Math.max(90, Math.round(rw * h / w));
    if (r.canvas.width !== rw || r.canvas.height !== rh) r.renderer.setSize(rw, rh, false);
    const asp = rw / rh;
    const fov = asp >= 16 / 9 ? FOV : 2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * (16 / 9) / asp) * 180 / Math.PI;
    if (r.camera.aspect !== asp || r.camera.fov !== fov) { r.camera.aspect = asp; r.camera.fov = fov; r.camera.updateProjectionMatrix(); }

    const DELAY = 200; // 先暗下來一點再開始放
    r.fx.setTime(Math.max(0, (t - DELAY) / 1000));
    r.fx.render(r.renderer, r.scene, r.camera);

    const env = clamp01(t / 350) * (1 - clamp01((t - (SHOW_MS + 100)) / 600));
    const now = assets.now ?? performance.now();
    const scene = assets.scene;
    const hasMask = !!scene && (scene.hasMask ? scene.hasMask(now) : !!scene.core);
    ctx.save();
    // 1. 變成夜晚
    const night = (o.night ?? 0.8) * env;
    if (night > 0.01) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(35,45,95,${night})`;
      ctx.fillRect(0, 0, w, h);
    }
    // 2. 煙火的光照亮整個畫面：縮成 16×9（平均顏色＋大概的位置）→ 64×36 模糊（不然放大會一格一格）→ 放大鋪滿
    if (!S.tiny) {
      S.tiny = new OffscreenCanvas(16, 9); S.tctx = S.tiny.getContext('2d');
      S.mid = new OffscreenCanvas(64, 36); S.mdc = S.mid.getContext('2d');
    }
    S.tctx.globalCompositeOperation = 'copy';
    S.tctx.drawImage(r.canvas, 0, 0, 16, 9);
    S.mdc.globalCompositeOperation = 'copy';
    S.mdc.filter = 'blur(5px)';
    S.mdc.drawImage(S.tiny, -8, -4.5, 80, 45);
    S.mdc.filter = 'none';
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    const light = (o.light ?? 1) * env;
    for (let k = light; k > 0.01; k -= 1) { ctx.globalAlpha = Math.min(1, k); ctx.drawImage(S.mid, 0, 0, w, h); }
    // 3. 人（已經變暗、被照亮）先切出來
    if (hasMask) {
      if (!S.me || S.me.width !== w || S.me.height !== h) { S.me = new OffscreenCanvas(w, h); S.mctx = S.me.getContext('2d'); }
      S.mctx.globalCompositeOperation = 'copy';
      S.mctx.drawImage(ctx.canvas, 0, 0);
      S.mctx.globalCompositeOperation = 'destination-in';
      S.mctx.drawImage(scene.core || scene.mask, 0, 0, w, h);
    }
    // 4. 煙火本體（有遮罩時在人後面，沒遮罩時淡一點免得蓋住臉）
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = env * (hasMask ? 1 : 0.8);
    ctx.drawImage(r.canvas, 0, 0, w, h);
    if (hasMask) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(S.me, 0, 0);
    }
    ctx.restore();
  },
};
