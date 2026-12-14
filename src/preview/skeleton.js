// 僅疊在試鏡頁 video 上，與輸出影像的 canvas 完全分開。
import { drawAxes } from './axes.js';
const fingers = [[0,1,2,3,4], [0,5,6,7,8], [5,9,10,11,12], [9,13,14,15,16], [13,17,18,19,20], [17,0]];
const body = [[15,13,11,12,14,16], [11,23,24,12], [23,25,27], [24,26,28]];
const face = [[70,63,105,66,107], [300,293,334,296,336], [33,159,133,145,33],
  [362,386,263,374,362], [61,13,291,14,61], [168,1], [234,152,454]];

export function mountSkeleton(video, engine, enabled) {
  const canvas = document.createElement('canvas');
  canvas.className = 'skeleton';
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  video.after(canvas);
  const ctx = canvas.getContext('2d');
  let expiry;
  function hide() { canvas.hidden = true; }
  video.addEventListener('emptied', hide);
  engine.listeners.add((frame) => {
    if ((!enabled() && !engine.previewAxes) || !engine.enabled || !video.srcObject || !video.videoWidth) return hide();
    const w = video.videoWidth, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.clearRect(0, 0, w, h);
    const scale = Math.max(1, w / 640);
    ctx.lineWidth = 1.5 * scale;
    ctx.lineJoin = 'round';
    if (enabled()) drawJoints(ctx, frame, w, h, scale);
    if (engine.previewAxes) drawAxes(ctx, frame.anchors, h);
    canvas.hidden = false;
    clearTimeout(expiry);
    expiry = setTimeout(hide, 300);
  });
}

export function drawJoints(ctx, frame, w, h, scale = 1) {
  function plot(points, stride, paths, color) {
    if (!points) return;
    ctx.strokeStyle = ctx.fillStyle = color;
    for (const path of paths) {
      let previous = null;
      for (const index of path) {
        const i = index * stride;
        const x = points[i] * w, y = points[i + 1] * h;
        if (!Number.isFinite(x + y) || (stride === 4 && points[i + 3] < 0.5)) {
          previous = null;
          continue;
        }
        if (previous) {
          ctx.beginPath(); ctx.moveTo(...previous); ctx.lineTo(x, y); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(x, y, 2 * scale, 0, Math.PI * 2); ctx.fill();
        previous = [x, y];
      }
    }
  }
  plot(frame.pose?.pts, 4, body, '#57efff');
  plot(frame.face?.pts, 3, face, '#ffdb67');
  for (const hand of frame.hands || []) plot(hand.pts, 3, fingers, '#68ffab');
}
