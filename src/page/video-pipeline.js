// 把真攝影機的視訊軌包起來：每一幀 → 送去偵測 → 有特效時畫上去 → 輸出新視訊軌。
// 兩種模式：
//   高效模式：MediaStreamTrackProcessor / Generator（跟著攝影機的幀走，切到背景分頁也不會卡）
//   相容模式：<video> → <canvas> → captureStream（所有 Chrome 都支援；高效模式失敗時自動改用）
// 失敗原因會記在 engine.errors，除錯面板會顯示出來，不會再「靜靜地」退回原始攝影機。
import { proxyTrack } from './audio-mixer.js';

export function wrapVideoTrack(track, { detector, engine }) {
  if (typeof MediaStreamTrackProcessor !== 'undefined' && typeof MediaStreamTrackGenerator !== 'undefined') {
    try {
      return fastPipeline(track, { detector, engine });
    } catch (e) {
      engine.errors.push('高效模式失敗，改用相容模式：' + (e.message || e));
      console.warn('[reaction-cam] 高效模式失敗，改用相容模式', e);
    }
  } else {
    engine.errors.push('這個 Chrome 沒有高效模式，改用相容模式');
  }
  return compatPipeline(track, { detector, engine });
}

function fastPipeline(track, { detector, engine }) {
  const processor = new MediaStreamTrackProcessor({ track });
  const generator = new MediaStreamTrackGenerator({ kind: 'video' });
  let canvas = null, ctx = null;
  const stats = { frames: 0, drawn: 0, mode: '高效模式' };

  const transformer = new TransformStream({
    transform(frame, controller) {
      const w = frame.displayWidth, h = frame.displayHeight;
      stats.frames++;
      stats.w = w; stats.h = h;
      if (engine.enabled) detector.maybeSend(frame, w, h, engine.needsHands(), engine.needsSeg(), engine.needsPose(), engine.settings, !!engine.force?.hands);
      const now = performance.now();
      if (engine.enabled) engine.observe(frame, w, h, now); // 背景學習（響指消失用；沒用到時直接跳過）
      if (!engine.enabled || !engine.hasActive(now)) {
        controller.enqueue(frame); // 沒特效就原封不動送出去，最省電
        return;
      }
      if (!canvas || canvas.width !== w || canvas.height !== h) {
        canvas = new OffscreenCanvas(w, h);
        ctx = canvas.getContext('2d');
      }
      ctx.drawImage(frame, 0, 0, w, h);
      engine.render(ctx, w, h, now);
      const out = new VideoFrame(canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined });
      frame.close();
      stats.drawn++;
      controller.enqueue(out);
    },
  });

  processor.readable.pipeThrough(transformer).pipeTo(generator.writable).catch((e) => {
    console.warn('[reaction-cam] 視訊管線結束', e);
  });
  const out = proxyTrack(generator, track);
  engine.pipelines.push(stats); // 全部建立成功才登記
  return out;
}

function compatPipeline(track, { detector, engine }) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  video.play().catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 480;
  const ctx = canvas.getContext('2d');
  const out = canvas.captureStream(30).getVideoTracks()[0];
  const stats = { frames: 0, drawn: 0, mode: '相容模式' };
  engine.pipelines.push(stats);

  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const w = video.videoWidth, h = video.videoHeight;
    if (w && h && video.readyState >= 2) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.drawImage(video, 0, 0, w, h);
      stats.frames++; stats.w = w; stats.h = h;
      const now = performance.now();
      if (engine.enabled) {
        detector.maybeSend(canvas, w, h, engine.needsHands(), engine.needsSeg(), engine.needsPose(), engine.settings, !!engine.force?.hands);
        engine.observe(canvas, w, h, now);
        if (engine.hasActive(now)) { engine.render(ctx, w, h, now); stats.drawn++; }
      }
    }
    schedule();
  };
  // 有畫面時跟著影片的幀走；分頁在背景時 requestVideoFrameCallback 會停，用計時器補
  const schedule = () => {
    if (document.hidden || !video.requestVideoFrameCallback) setTimeout(tick, 33);
    else video.requestVideoFrameCallback(tick);
  };
  schedule();
  proxyTrack(out, track);
  const stop = out.stop;
  out.stop = () => { stopped = true; stop(); };
  return out;
}
