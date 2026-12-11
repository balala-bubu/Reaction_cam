// 效果：一張圖從中間彈出來蓋滿畫面，帶震動，最後淡出。
// t = 觸發後經過的毫秒數。圖片的位置與大小由 o.view 決定（設定頁「顯示範圍」）。
import { layoutImage } from './image-layout.js';

export default {
  name: 'popupImage',
  description: '圖片彈出蓋滿畫面＋震動，最後淡出',
  params: {
    durationMs: '總長度，預設 2200',
    shake: '震動強度 0~2，預設 1',
    cover: '預設顯示方式："cover" 蓋滿（會裁切）或 "contain" 完整顯示；使用者在設定頁調整過就以設定為準',
  },
  duration: (o) => o.durationMs ?? 2200,
  draw(ctx, w, h, t, o, assets) {
    const dur = o.durationMs ?? 2200;
    const shake = o.shake ?? 1;
    // 彈出：0.55 倍起跳 → 約 0.07 秒滿版 → 0.14 秒衝到 1.18 倍 → 回彈穩定（阻尼彈簧）
    // 第一幀就要夠大，才會覺得「一挑眉就出來」
    const s = 1 - 0.45 * Math.exp(-t / 150) * Math.cos(t / 45);
    // 震動：幾個不同頻率疊起來，隨時間衰減
    const amp = shake * 0.05 * Math.exp(-t / 450);
    const dx = amp * w * (Math.sin(t * 0.071) * 0.6 + Math.sin(t * 0.153 + 1.3) * 0.4);
    const dy = amp * h * (Math.sin(t * 0.089 + 0.7) * 0.6 + Math.sin(t * 0.131 + 2.1) * 0.4);
    const rot = shake * 0.06 * Math.exp(-t / 300) * Math.sin(t * 0.06);
    const alpha = t > dur - 250 ? Math.max(0, (dur - t) / 250) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 底色先壓暗，避免彈出途中露出原畫面太多
    ctx.fillStyle = `rgba(0,0,0,${0.55 * Math.min(1, t / 30)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 + dx, h / 2 + dy);
    ctx.rotate(rot);
    // 畫面稍微放大一點（1.1），震動時邊緣才不會露出來
    ctx.scale(s * 1.1, s * 1.1);
    const img = assets.image;
    if (img) {
      const L = layoutImage(w, h, img, { fit: o.cover ?? 'cover', ...(o.view || {}) });
      ctx.drawImage(img, L.x, L.y, L.w, L.h);
    } else {
      ctx.fillStyle = '#222';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(h * 0.4)}px sans-serif`;
      ctx.fillText('🤨', 0, -h * 0.06);
      ctx.font = `${Math.round(h * 0.05)}px sans-serif`;
      ctx.fillText('在擴充設定上傳圖片', 0, h * 0.3);
    }
    ctx.restore();
  },
};
