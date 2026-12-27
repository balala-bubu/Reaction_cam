// 跑在擴充自己的 iframe 裡（不受 Meet 網頁 CSP 限制）。
// 收到 ImageBitmap → MediaPipe FaceLandmarker → 回傳關鍵點 + 表情係數。
// 0.20.1：試鏡頁／網站版改在背景執行緒（Web Worker）跑同一份檔案；Meet 照舊用 iframe。Worker 裡沒有 chrome.*、document。
// 以後要加手部 / 身體偵測，在這裡多開一個 landmarker，並把結果放進同一個回傳物件。
import { FaceLandmarker, HandLandmarker, ImageSegmenter, PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { msg } from '../lib/ext-id.js';

const inWorker = typeof document === 'undefined';
const asset = (p) => new URL(p, self.location.href).href; // detector.js／detector.html 都在擴充根目錄

let face = null;
let hands = null;
let handTick = 0, lastFrameId = null;
let lastHands = [];
let handError = null;
// 人像分割（響指消失用）：第一次有人要才載入
let seg = null, segError = null, segLoading = null, segDelegate = 'GPU', fileset = null;
// 身體姿勢（0.9.11 抱頭閉嘴：看手肘）：第一次有人要才載入
let pose = null, poseError = null, poseLoading = null, poseTick = 0, lastPose = null, poseAt = null;
let port = null;
let lastTs = 0;

// 載入分階段：臉部模型好了就先回報「就緒」（巨石強森這種只看臉的反應馬上能用），
// 手部模型在背景繼續載入；任何一步卡太久都會回報錯誤，不會讓整個偵測器停住。
let stage = '載入引擎';
let report = () => {};
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + '載入逾時')), ms))]);

async function init() {
  fileset = await withTimeout(FilesetResolver.forVisionTasks(asset('wasm')), 30000, '引擎');
  const make = (delegate) =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: asset('models/face_landmarker.task'), delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
  const makeHands = (delegate) =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: asset('models/hand_landmarker.task'), delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.3,
      minHandPresenceConfidence: 0.3,
      minTrackingConfidence: 0.3, // 0.9.6：手轉向鏡頭（手指朝鏡頭）時模型單看一張找不到手，靠追蹤上一幀撐住
    });
  stage = '載入臉部模型'; report();
  let delegate = 'GPU';
  try {
    face = await withTimeout(make('GPU'), 20000, '臉部模型（GPU）');
  } catch (e) {
    console.warn('[reaction-cam] GPU 不可用，改用 CPU', e);
    delegate = 'CPU';
    face = await withTimeout(make('CPU'), 30000, '臉部模型');
  }
  segDelegate = delegate;
  stage = '載入手部模型'; report();
  // 手部模型不擋住「就緒」
  (async () => {
    try { hands = await withTimeout(makeHands(delegate), 20000, '手部模型'); } catch (e) {
      console.warn('[reaction-cam] 手部模型 GPU 載入失敗，改用 CPU', e);
      try { hands = await withTimeout(makeHands('CPU'), 30000, '手部模型'); } catch (e2) { handError = String(e2.message || e2).slice(0, 60); }
    }
    stage = '完成'; report();
  })();
}

function loadSeg() {
  if (segLoading || !fileset) return;
  const make = (delegate) => ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: asset('models/selfie_segmenter.tflite'), delegate },
    runningMode: 'VIDEO',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  segLoading = (async () => {
    try { seg = await withTimeout(make(segDelegate), 20000, '人像模型'); } catch (e) {
      console.warn('[reaction-cam] 人像模型 GPU 載入失敗，改用 CPU', e);
      try { seg = await withTimeout(make('CPU'), 30000, '人像模型'); } catch (e2) { segError = String(e2.message || e2).slice(0, 60); }
    }
  })();
}

function loadPose() {
  if (poseLoading || !fileset) return;
  const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: asset('models/pose_landmarker_lite.task'), delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.3,
    minPosePresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  });
  poseLoading = (async () => {
    try { pose = await withTimeout(make(segDelegate), 20000, '身體模型'); } catch (e) {
      console.warn('[reaction-cam] 身體模型 GPU 載入失敗，改用 CPU', e);
      try { pose = await withTimeout(make('CPU'), 30000, '身體模型'); } catch (e2) { poseError = String(e2.message || e2).slice(0, 60); }
    }
  })();
}

// 人像遮罩：0~255（越大越像人），大小跟送來的畫面一樣（384 寬）
function runSeg(bitmap, ts) {
  const r = seg.segmentForVideo(bitmap, ts);
  try {
    const masks = r.confidenceMasks || [];
    const m = masks[masks.length - 1];
    if (!m) return null;
    const f = m.getAsFloat32Array();
    const data = new Uint8Array(f.length);
    for (let i = 0; i < f.length; i++) data[i] = f[i] * 255;
    return { data, w: m.width, h: m.height };
  } finally { r.close?.(); }
}

function onFrame(msg) {
  const { bitmap, id } = msg;
  let result = { type: 'result', id, face: null, hands: [] };
  const transfer = [];
  try {
    // 停用或中斷後的第一幀重新推論，避免沿用舊手勢。
    const restart = lastFrameId == null || id - lastFrameId > 250 || id <= lastFrameId;
    lastFrameId = id;
    if (restart || !msg.hands || msg.hands === 'fast') { handTick = 0; lastHands = []; }
    if (restart || !msg.pose) { poseTick = 0; lastPose = null; }
    // detectForVideo 要求時間戳遞增
    const ts = Math.max(performance.now(), lastTs + 1);
    lastTs = ts;
    const t0 = performance.now();
    const r = face.detectForVideo(bitmap, ts);
    // 手：只有在有啟用的反應需要手時才跑（省電）
    if (msg.hands && hands && (msg.hands === 'fast' || handTick++ % 2 === 0)) {
      lastHands = [];
      const h = hands.detectForVideo(bitmap, ts);
      result.handFresh = true;
      for (let k = 0; k < (h.landmarks || []).length; k++) {
        const lm = h.landmarks[k];
        const pts = new Float32Array(lm.length * 3);
        for (let i = 0; i < lm.length; i++) { pts[i * 3] = lm[i].x; pts[i * 3 + 1] = lm[i].y; pts[i * 3 + 2] = lm[i].z; }
        lastHands.push({ pts, sampleAt: id, side: h.handedness?.[k]?.[0]?.categoryName || '' });
      }
    }
    if (msg.hands && hands) {
      // 這次沒跑手的話，沿用上次的結果（複製一份才能轉交）
      for (const hd of lastHands) { const pts = new Float32Array(hd.pts); result.hands.push({ pts, sampleAt: hd.sampleAt, side: hd.side }); transfer.push(pts.buffer); }
    }
    result.handModel = hands ? 'ok' : (handError || 'loading');
    // 身體：只有在有啟用的反應需要時才跑；每 2 次偵測跑 1 次（抱頭是慢動作），'fast'＝每次都跑
    if (msg.pose) {
      if (!pose) loadPose();
      else {
        if (msg.pose === 'fast' || poseTick++ % 2 === 0) {
          poseAt = id;
          const p = pose.detectForVideo(bitmap, ts);
          const lm = p.landmarks?.[0];
          lastPose = null;
          if (lm) {
            lastPose = new Float32Array(lm.length * 4); // x, y, z, visibility
            for (let i = 0; i < lm.length; i++) { lastPose[i * 4] = lm[i].x; lastPose[i * 4 + 1] = lm[i].y; lastPose[i * 4 + 2] = lm[i].z; lastPose[i * 4 + 3] = lm[i].visibility ?? 1; }
          }
        }
        if (lastPose) { const pp = new Float32Array(lastPose); result.pose = { pts: pp, sampleAt: poseAt }; transfer.push(pp.buffer); }
      }
      result.poseModel = pose ? 'ok' : (poseError || 'loading');
    }
    if (msg.seg) {
      if (!seg) loadSeg();
      else {
        const sm = runSeg(bitmap, ts);
        if (sm) { result.seg = sm; transfer.push(sm.data.buffer); }
      }
      result.segModel = seg ? 'ok' : (segError || 'loading');
    }
    result.ms = performance.now() - t0;
    result.aspect = bitmap.width / bitmap.height;
    if (r.faceLandmarks && r.faceLandmarks.length) {
      const lm = r.faceLandmarks[0];
      const pts = new Float32Array(lm.length * 3);
      for (let i = 0; i < lm.length; i++) {
        pts[i * 3] = lm[i].x; pts[i * 3 + 1] = lm[i].y; pts[i * 3 + 2] = lm[i].z;
      }
      const blend = {};
      const cats = r.faceBlendshapes?.[0]?.categories || [];
      for (const c of cats) blend[c.categoryName] = c.score;
      result.face = { pts, blend, sampleAt: id, aspect: bitmap.width / bitmap.height };
      transfer.push(pts.buffer);
    }
    bitmap.close();
    port.postMessage(result, transfer);
    return;
  } catch (e) {
    result.error = String(e);
  }
  try { bitmap.close(); } catch {}
  port.postMessage(result);
}

let announce = null;
self.addEventListener('message', (ev) => {
  if (ev.data?.type === msg('rc-connect') && ev.ports?.[0] && !port) {
    port = ev.ports[0];
    clearInterval(announce);
    port.onmessage = (e) => { if (e.data?.type === 'frame' && face) onFrame(e.data); };
    report = () => port.postMessage({ type: 'stage', stage, handModel: hands ? 'ok' : (handError || 'loading') });
    report();
    port.postMessage({ type: face ? 'ready' : 'loading' });
    if (!face) readyPromise.then(() => port.postMessage({ type: 'ready' }), (e) => port.postMessage({ type: 'error', error: String(e.message || e) }));
  }
});

const readyPromise = init();
readyPromise.catch((e) => console.error('[reaction-cam] 偵測器載入失敗', e));
// 一直報到主頁面接上為止
const hello = () => (inWorker ? self.postMessage({ type: msg('rc-detector-hello') }) : parent.postMessage({ type: msg('rc-detector-hello') }, '*'));
announce = setInterval(hello, 500);
hello();
