// 隔離世界的內容指令碼：能用 chrome.* API，但碰不到 Meet 的 JS。
// 工作：1) 插入偵測器 iframe  2) 把設定從 chrome.storage 轉交給頁面指令碼 page.js
import { STORAGE_KEY, mergeSettings } from '../lib/settings.js';
import { EXT_ID, msg } from '../lib/ext-id.js';
import { withBundled } from '../lib/bundled.js';

const FRAME_ID = `reaction-cam-detector-${EXT_ID}`;

function insertDetector() {
  if (document.getElementById(FRAME_ID)) return;
  const f = document.createElement('iframe');
  f.id = FRAME_ID;
  f.src = chrome.runtime.getURL('detector.html');
  f.setAttribute('aria-hidden', 'true');
  // 放在畫面內（右下角 2px、幾乎透明）：放在畫面外的話，Chrome 會把它當成看不到的框架而降速
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;opacity:0.01;pointer-events:none;z-index:2147483647;';
  (document.body || document.documentElement).appendChild(f);
}

function sendSettings() {
  chrome.storage.local.get(STORAGE_KEY, async (res) => {
    // 沒上傳的圖片／音效，從擴充資料夾裡的「素材」補上
    const settings = await withBundled(mergeSettings(res[STORAGE_KEY]));
    window.postMessage({ type: msg('rc-settings'), settings }, location.origin);
  });
}

// 彈窗問狀態 → 問頁面 → 回覆彈窗（頁面沒回應就回報 page:false）
chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m?.type !== 'rc-status') return;
  let done = false;
  const onMsg = (ev) => {
    if (ev.source !== window || ev.data?.type !== msg('rc-status')) return;
    done = true; window.removeEventListener('message', onMsg);
    reply({ page: true, ...ev.data.status });
  };
  window.addEventListener('message', onMsg);
  window.postMessage({ type: msg('rc-status-req') }, location.origin);
  setTimeout(() => { if (!done) { window.removeEventListener('message', onMsg); reply({ page: false }); } }, 800);
  return true;
});

// 試鏡頁和網站版：iframe 跟頁面同一個來源，Chrome 會放在同一條執行緒，模型載入和每次辨識都會卡住整頁（0.20.1）
// → 改用 Web Worker。Meet 是不同來源，iframe 本來就在另一個行程，不用改（而且 Meet 的 CSP 也不給開）。
let worker = null;
function startWorker() {
  if (worker) return;
  const fallback = () => { worker?.terminate(); worker = null; ownPage = false; insertDetector(); };
  try {
    worker = new Worker(chrome.runtime.getURL('detector.js'));
    let linked = false;
    worker.onerror = (e) => { if (!linked) { console.warn('[reaction-cam] 背景執行緒開不了，改用 iframe', e.message); fallback(); } };
    worker.onmessage = (ev) => {
      if (linked || ev.data?.type !== msg('rc-detector-hello')) return;
      linked = true;
      const ch = new MessageChannel();
      worker.postMessage({ type: msg('rc-connect') }, [ch.port2]);
      window.postMessage({ type: msg('rc-detector-port') }, location.origin, [ch.port1]);
    };
    window.addEventListener('message', (ev) => { if (ev.source === window && ev.data?.type === msg('rc-detector-fallback')) fallback(); });
  } catch { fallback(); }
}
let ownPage = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && location.href.startsWith(chrome.runtime.getURL(''));

if (ownPage) startWorker(); else insertDetector();
// body 出現後再確認一次（document_start 時可能只有 <html>）
document.addEventListener('DOMContentLoaded', () => { if (!ownPage) insertDetector(); });

sendSettings();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) sendSettings();
});
window.addEventListener('message', (ev) => {
  if (ev.source === window && ev.data?.type === msg('rc-want-settings')) sendSettings();
  if (ev.source === window && ev.data?.type === msg('rc-save-settings')) {
    // 除錯面板裡調整門檻時寫回 storage
    chrome.storage.local.get(STORAGE_KEY, (res) => {
      const s = mergeSettings(res[STORAGE_KEY]);
      const p = ev.data.patch || {};
      if (p.reactions) for (const id of Object.keys(p.reactions)) s.reactions[id] = { ...s.reactions[id], ...p.reactions[id] };
      for (const k of Object.keys(p)) if (k !== 'reactions') s[k] = p[k];
      delete s._by; // 不是設定頁寫的 → 每個頁面都要更新
      chrome.storage.local.set({ [STORAGE_KEY]: s });
    });
  }
});
