// 跑在 Meet 網頁本身（MAIN world），在 Meet 拿攝影機之前把 getUserMedia 換掉。
import { DetectorClient } from './detector-client.js';
import { AudioMixer } from './audio-mixer.js';
import { Engine } from './engine.js';
import { wrapVideoTrack } from './video-pipeline.js';
import { mountDebugPanel } from './debug-panel.js';
import { mountDock } from './dock.js';
import { EXT_ID, VERSION, msg } from '../lib/ext-id.js';
import { showConflictBanner } from './conflict-banner.js';

(() => {
  // 同一個擴充只跑一次；用 EXT_ID 區分，舊版（不同 ID）就算還裝著也不會讓新版停擺
  const apps = (window.__reactionCamApps ||= {});
  if (apps[EXT_ID]) return;
  const other = window.__reactionCam && window.__reactionCam.extId !== EXT_ID ? window.__reactionCam : null;
  const mixer = new AudioMixer();
  const engine = new Engine(mixer);
  const detector = new DetectorClient((frame, now) => engine.onDetection(frame, now));
  const app = { engine, detector, mixer, settings: null, extId: EXT_ID, version: VERSION };
  apps[EXT_ID] = app;
  window.__reactionCam = app; // 方便除錯：在 DevTools 輸入 __reactionCam.engine.fire('rock-eyebrow')

  // 選用功能（面板）：出錯也不能影響核心
  let panel = { sync() {} };
  try { panel = mountDebugPanel(app); app.panel = panel; } catch (e) { console.warn('[reaction-cam] 面板載入失敗', e); }
  let dock = { sync() {} };
  try { dock = mountDock(app); app.dock = dock; } catch (e) { console.warn('[reaction-cam] 控制台載入失敗', e); }
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.type !== msg('rc-settings')) return;
    app.settings = ev.data.settings;
    engine.applySettings(app.settings).catch((e) => console.warn('[reaction-cam] 素材載入失敗', e));
    try { panel.sync(app.settings); } catch (e) { console.warn('[reaction-cam] 面板顯示失敗', e); }
    try { dock.sync(app.settings); } catch (e) { console.warn('[reaction-cam] 控制台顯示失敗', e); }
  });
  window.postMessage({ type: msg('rc-want-settings') }, location.origin);

  // 擴充圖示的彈窗會透過 bridge 問「這個分頁的狀態」
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.type !== msg('rc-status-req')) return;
    const p = engine.pipelines;
    window.postMessage({ type: msg('rc-status'), status: {
      version: VERSION, detector: detector.status, stage: detector.stage || '',
      cams: p.length, frames: p.reduce((n, x) => n + x.frames, 0), mode: p[0]?.mode || '',
      mic: mixer.wrapped, enabled: engine.enabled, errors: engine.errors.slice(-3),
    } }, location.origin);
  });

  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) return;
  const original = md.getUserMedia.bind(md);
  mixer.rawGetUserMedia = original; // 響指偵測另開沒降噪的麥克風用（不會再被我們自己接管）

  md.getUserMedia = async function (constraints) {
    const stream = await original(constraints);
    // 就算目前「停用」也照樣接管：停用時管線直接放行原畫面、不偵測；之後勾回「啟用」立刻生效，不用重開攝影機
    // 視訊、聲音分開處理，其中一個失敗不會拖累另一個；失敗原因記下來給面板顯示
    const out = new MediaStream();
    for (const t of stream.getVideoTracks()) {
      try { out.addTrack(wrapVideoTrack(t, { detector, engine })); } catch (e) {
        engine.errors.push('攝影機接管失敗：' + (e.message || e));
        console.warn('[reaction-cam] 攝影機接管失敗，改用原始攝影機', e);
        out.addTrack(t);
      }
    }
    for (const t of stream.getAudioTracks()) {
      try { out.addTrack(mixer.wrap(t)); } catch (e) {
        engine.errors.push('麥克風接管失敗：' + (e.message || e));
        console.warn('[reaction-cam] 麥克風接管失敗，改用原始麥克風', e);
        out.addTrack(t);
      }
    }
    return out;
  };

  // 最後才做提醒（選用功能）：偵測到舊版也裝著
  if (other || Object.keys(apps).length > 1) {
    try { showConflictBanner(); } catch (e) { console.warn('[reaction-cam] 提醒顯示失敗', e); }
  }
})();
