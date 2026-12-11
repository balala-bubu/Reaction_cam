// 效果：圖片在畫面裡淡入，慢慢往上飄到一個定點停住（輕輕上下浮動），最後淡出。
// 不蓋滿畫面、不壓暗。適合配背景音樂：matchSound 時長度跟著音樂（engine 會給 o.soundMs）。
import { layoutImage } from './image-layout.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default {
  name: 'floatUp',
  description: '圖片在畫面裡慢慢往上飄到定點停住、輕輕浮動，最後淡出（可配背景音樂）',
  params: {
    durationMs: '總長度，預設 6000（matchSound 且有音樂時改用音樂長度）',
    matchSound: 'true＝有上傳音樂時，圖片停留到音樂播完（3～30 秒），預設 true',
    size: '圖片大小（畫面的幾倍），預設 0.55',
    fromY: '一開始的位置（圖片中心在畫面高度的幾成），預設 0.72',
    toY: '飄到的定點（畫面高度的幾成），預設 0.42',
    riseMs: '飄到定點要多久，預設 1800',
  },
  duration(o) {
    if (o.matchSound !== false && o.soundMs > 0) return clamp(o.soundMs, 3000, 30000);
    return o.durationMs ?? 6000;
  },
  stopSoundAtEnd: true, // 圖片消失時把背景音樂停掉
  draw(ctx, w, h, t, o, assets) {
    const dur = this.duration(o);
    const size = o.size ?? 0.55, fromY = o.fromY ?? 0.72, toY = o.toY ?? 0.42, riseMs = o.riseMs ?? 1800;
    const p = clamp(t / riseMs, 0, 1);
    const ease = 1 - Math.pow(1 - p, 3);                   // 一開始快、接近定點慢下來
    const bob = Math.sin(t / 650) * h * 0.012 * p;         // 到了之後輕輕上下浮
    const sway = Math.sin(t / 900) * 0.025 * p;            // 一點點左右擺
    const cy = h * (fromY + (toY - fromY) * ease) + bob;
    const alpha = Math.min(clamp(t / 350, 0, 1), clamp((dur - t) / 500, 0, 1));
    const s = size * (0.9 + 0.1 * ease);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(w / 2, cy);
    ctx.rotate(sway);
    ctx.scale(s, s);
    const img = assets.image;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = h * 0.05;
    ctx.shadowOffsetY = h * 0.02;
    if (img) {
      const L = layoutImage(w, h, img, { fit: 'contain', ...(o.view || {}) });
      ctx.drawImage(img, L.x, L.y, L.w, L.h);
    } else {
      ctx.fillStyle = 'rgba(30,30,40,0.85)';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(h * 0.4)}px sans-serif`;
      ctx.fillText('😌', 0, -h * 0.06);
      ctx.font = `${Math.round(h * 0.06)}px sans-serif`;
      ctx.fillText('在擴充設定上傳圖片', 0, h * 0.32);
    }
    ctx.restore();
  },
};
