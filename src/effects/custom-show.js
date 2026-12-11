// 效果：自訂動作用的四種呈現方式（0.12.0）
//   popup  彈出蓋滿＋震動（跟巨石強森一樣，直接用 popupImage）
//   full   全螢幕：淡入、慢慢放大、淡出（不震動）
//   fly    從旁邊飛進來：左／右／下，彈一下停住，最後飛出去
//   follow 跟著手：圖片貼在手上（沒看到手就放在頭上方），會平滑跟隨
// 沒上傳圖片時畫動作名稱（o.label）。
import popupImage from './popup-image.js';

const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const back = (t) => { t = Math.min(1, Math.max(0, t)); const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

function drawThing(ctx, img, cx, cy, boxH, label) {
  if (img) {
    const k = boxH / img.height;
    ctx.drawImage(img, cx - (img.width * k) / 2, cy - boxH / 2, img.width * k, boxH);
    return;
  }
  const fs = boxH * 0.28;
  ctx.font = `bold ${fs}px system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif`;
  const tw = ctx.measureText(label || '自訂').width;
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  const pw = tw + fs, ph = fs * 1.7;
  ctx.beginPath(); ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2); ctx.fill();
  ctx.fillStyle = '#2C2C2A'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label || '自訂', cx, cy);
}

// 手（或頭）在畫面上的位置：手掌中心；沒有手就用頭頂上方
function anchor(frame, w, h) {
  const hd = frame?.hands?.[0];
  if (hd) { let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { x += hd.pts[i * 3] / 5; y += hd.pts[i * 3 + 1] / 5; } return [x * w, y * h - 0.08 * h]; }
  const f = frame?.face?.pts;
  if (f) return [f[10 * 3] * w, f[10 * 3 + 1] * h - 0.12 * h];
  return null;
}

export default {
  name: 'customShow',
  description: '自訂動作的呈現方式：popup 彈出、full 全螢幕、fly 從旁邊飛進來、follow 跟著手',
  params: { mode: 'popup / full / fly / follow', durationMs: '長度，預設 2200', size: '圖片大小（畫面高的幾倍），預設 0.6', side: 'fly 從哪邊來：left / right / bottom', label: '沒有圖片時顯示的文字' },
  duration: (o) => o.durationMs ?? 2200,
  draw(ctx, w, h, t, o, assets) {
    const mode = o.mode || 'popup', dur = o.durationMs ?? 2200, img = assets.image;
    if (mode === 'popup') {
      if (img) return popupImage.draw(ctx, w, h, t, { ...o, cover: o.view?.fit || 'contain' }, assets);
      ctx.save(); const s = 1 - 0.45 * Math.exp(-t / 150) * Math.cos(t / 45);
      ctx.globalAlpha = t > dur - 250 ? Math.max(0, (dur - t) / 250) : 1;
      ctx.translate(w / 2, h / 2); ctx.scale(s, s); drawThing(ctx, null, 0, 0, h * 0.5, o.label); ctx.restore(); return;
    }
    const out = Math.max(0, Math.min(1, (dur - t) / 350));
    const size = (o.size ?? 0.6) * h;
    ctx.save();
    if (mode === 'full') {
      ctx.globalAlpha = Math.min(1, t / 200) * out;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      const z = 1 + 0.06 * (t / dur);
      if (img) { const k = Math.max(w / img.width, h / img.height) * z; ctx.drawImage(img, w / 2 - (img.width * k) / 2, h / 2 - (img.height * k) / 2, img.width * k, img.height * k); }
      else drawThing(ctx, null, w / 2, h / 2, h * 0.5 * z, o.label);
    } else if (mode === 'fly') {
      const side = o.side || 'right';
      const tin = back(t / 450), tout = ease((t - (dur - 380)) / 380);
      const k = img ? size / img.height : 1, iw = img ? img.width * k : size * 1.6;
      let cx = w / 2, cy = h - size / 2 - h * 0.04;
      if (side === 'left') cx = -iw / 2 + (w * 0.22 + iw / 2) * tin - (w * 0.22 + iw) * tout, cy = h / 2;
      else if (side === 'right') cx = w + iw / 2 - (w * 0.22 + iw / 2) * tin + (w * 0.22 + iw) * tout, cy = h / 2;
      else cy = h + size / 2 - (size + h * 0.04) * tin + (size + h * 0.1) * tout;
      ctx.translate(cx, cy); ctx.rotate((side === 'left' ? -1 : side === 'right' ? 1 : 0) * 0.08 * Math.sin(Math.min(1, t / 600) * Math.PI));
      drawThing(ctx, img, 0, 0, size, o.label);
    } else if (mode === 'follow') {
      const st = assets.state || {};
      const p = anchor(assets.frame, w, h);
      if (p) {
        if (!st.p) st.p = p;
        else { st.p[0] += (p[0] - st.p[0]) * 0.35; st.p[1] += (p[1] - st.p[1]) * 0.35; }
      }
      const q = st.p || [w / 2, h / 2];
      const s = back(t / 300) * out;
      ctx.globalAlpha = out;
      ctx.translate(q[0], q[1] - size * 0.35); ctx.scale(s, s);
      drawThing(ctx, img, 0, 0, size * 0.7, o.label);
    }
    ctx.restore();
  },
};
