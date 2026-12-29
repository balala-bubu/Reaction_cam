// 「顯示範圍」編輯器（試鏡頁用）：16:9 預覽框（跟會議畫面同比例），拖曳移動、滑桿／滾輪縮放、蓋滿／完整顯示、▶ 預覽彈出效果。
// 設定頁（popup.js）有自己的一份同樣的做法；存的格式一樣：reactions[id][圖片欄位 + 'View'] = {fit, zoom, x, y}
import { h } from './dom.js';
import { layoutImage, DEFAULT_VIEW } from '../effects/image-layout.js';
import { loadImageAsset, frameOf } from './animated-image.js';
import { effects } from '../effects/index.js';

// opts: { imgSrc, initial（已存的 view）, onCommit(view), playSound() }
export function viewEditor(r, opts) {
  const def = r.effect?.params?.cover === 'contain' ? 'contain' : 'cover';
  let v = { ...DEFAULT_VIEW, fit: def, ...(opts.initial || {}) };
  const W = 480, H = 270;
  const cv = h('canvas', { width: W, height: H, class: 'view' });
  const g = cv.getContext('2d');
  const img = new Image();
  img.src = opts.imgSrc;
  let anim = null; // 預覽時 GIF 也會動
  loadImageAsset(opts.imgSrc).then((a) => { anim = a; }).catch(() => {});
  const draw = () => {
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    if (!img.width) return;
    const L = layoutImage(W, H, img, v);
    g.drawImage(img, W / 2 + L.x, H / 2 + L.y, L.w, L.h);
  };
  img.onload = draw;
  const commit = () => opts.onCommit({ ...v });

  let drag = null;
  cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, v: { ...v } }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => {
    if (!drag || !img.width) return;
    const L = layoutImage(W, H, img, v);
    const k = W / cv.getBoundingClientRect().width; // 畫面縮小顯示時，滑鼠移動量要換算回 480 寬
    v.x = drag.v.x - ((e.clientX - drag.x) * k) / L.w;
    v.y = drag.v.y - ((e.clientY - drag.y) * k) / L.h;
    draw();
  };
  cv.onpointerup = () => { if (drag) { drag = null; commit(); } };
  const zoom = h('input', { type: 'range', min: 0.3, max: 4, step: 0.05 });
  const zoomTxt = h('span', { class: 'val' }, `${Number(v.zoom).toFixed(2)} 倍`);
  const setZoom = (z) => { v.zoom = z; zoom.value = z; zoomTxt.textContent = `${Number(z).toFixed(2)} 倍`; draw(); };
  zoom.value = v.zoom;
  zoom.oninput = () => setZoom(Number(zoom.value));
  zoom.onchange = commit;
  cv.onwheel = (e) => { e.preventDefault(); setZoom(Math.min(4, Math.max(0.3, v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)))); clearTimeout(cv._t); cv._t = setTimeout(commit, 300); };

  const fitBtn = (fit, text) => h('button', { class: 'ghost', onclick: () => { v.fit = fit; setZoom(1); commit(); } }, text);
  const reset = h('button', { class: 'ghost', onclick: () => { v = { ...DEFAULT_VIEW, fit: def }; setZoom(1); commit(); } }, '重設');

  // ▶ 預覽：用跟會議裡一模一樣的效果程式，在預覽框播一次彈出＋震動，並播放音效
  const play = h('button', { class: 'ghost', onclick: () => {
    const fx = effects[r.effect.type];
    if (!fx) return;
    const params = { ...(r.effect.params || {}), view: { ...v } };
    const dur = fx.duration(params);
    opts.playSound?.();
    const t0 = performance.now();
    const frame = (now) => {
      const t = now - t0;
      fakeCamera(g, W, H);
      if (t < dur) { fx.draw(g, W, H, t, params, { image: frameOf(anim, t, t0) || img }); requestAnimationFrame(frame); } else draw();
    };
    requestAnimationFrame(frame);
  } }, '▶ 預覽彈出效果');

  return h('div', { class: 'viewbox' },
    h('div', { class: 'hint' }, '彈出圖片的大小與位置（框內就是會議裡看到的樣子）：拖曳移動、滾輪或滑桿改大小'),
    cv,
    h('div', { class: 'rowx' }, h('span', {}, '大小'), zoom, zoomTxt),
    h('div', { class: 'btnrow' }, fitBtn('cover', '蓋滿畫面'), fitBtn('contain', '完整顯示'), reset, play));
}

// 預覽時的假攝影機畫面（灰色背景＋人形），讓你看得出圖片蓋住多少
function fakeCamera(g, W, H) {
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#5b6270'); grd.addColorStop(1, '#2d313a');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  g.fillStyle = '#9aa1ad';
  g.beginPath(); g.arc(W / 2, H * 0.42, H * 0.16, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(W / 2, H * 1.02, H * 0.42, H * 0.36, 0, 0, Math.PI * 2); g.fill();
}
