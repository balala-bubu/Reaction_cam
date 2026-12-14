// 僅繪製於本機診斷畫布。與影片一起套用 CSS 鏡像，不改變左右手標記。
import { Vector3 } from 'three';

export function drawAxes(ctx, anchors, height) {
  ctx.save();
  ctx.lineWidth = Math.max(1.5, height / 360);
  ctx.lineCap = 'round';
  for (const [key, a] of Object.entries(anchors || {})) {
    const { x, y } = a.position;
    const length = Math.min(0.085, Math.max(0.016, a.scale * 0.25));
    ctx.globalAlpha = a.opacity;
    for (const [i, color] of ['#ff636b', '#7aff9d', '#63acff'].entries()) {
      const end = new Vector3().setComponent(i, length).applyQuaternion(a.quaternion);
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(x * height, y * height);
      ctx.lineTo((x + end.x) * height, (y + end.y) * height); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x * height, y * height, key.endsWith('Tip') ? 2 : 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
