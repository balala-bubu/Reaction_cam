// 隔離世界的內容指令碼：能用 chrome.* API，但碰不到 Meet 的 JS。
// 工作：1) 插入偵測器 iframe  2) 把設定從 chrome.storage 轉交給頁面指令碼 page.js
import { STORAGE_KEY, mergeSettings } from '../lib/settings.js';
import { EXT_ID, msg } from '../lib/ext-id.js';
import { LEARNING_KEY, cleanItem, cleanItems, validId } from '../lib/learning.js';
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

// 誤判回饋的學習樣本（0.19.0）：跟設定分開存，改一筆不用重送所有圖片音效
function sendLearning() {
  chrome.storage.local.get(LEARNING_KEY, (res) => {
    window.postMessage({ type: msg('rc-learning'), learning: { items: cleanItems(res[LEARNING_KEY]) } }, location.origin);
  });
}
let learnQueue = Promise.resolve(); // 排隊寫，連按兩下才不會互相蓋掉
function saveLearning(id, item) {
  if (!validId(id)) return;
  learnQueue = learnQueue.then(async () => {
    const items = cleanItems((await chrome.storage.local.get(LEARNING_KEY))[LEARNING_KEY]);
    const c = cleanItem(item);
    if (c) items[id] = c; else delete items[id];
    await chrome.storage.local.set({ [LEARNING_KEY]: { version: 1, items } });
  }).catch((e) => console.warn('[reaction-cam] 學習資料寫入失敗', e));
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

insertDetector();
// body 出現後再確認一次（document_start 時可能只有 <html>）
document.addEventListener('DOMContentLoaded', insertDetector);

sendSettings();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) sendSettings();
  if (area === 'local' && changes[LEARNING_KEY]) sendLearning();
});
window.addEventListener('message', (ev) => {
  if (ev.source === window && ev.data?.type === msg('rc-want-settings')) sendSettings();
  if (ev.source === window && ev.data?.type === msg('rc-want-learning')) sendLearning();
  if (ev.source === window && ev.data?.type === msg('rc-save-learning')) saveLearning(ev.data.id, ev.data.item);
  if (ev.source === window && ev.data?.type === msg('rc-save-settings')) {
    // 除錯面板裡調整門檻時寫回 storage
    chrome.storage.local.get(STORAGE_KEY, (res) => {
      const s = mergeSettings(res[STORAGE_KEY]);
      const p = ev.data.patch || {};
      if (p.reactions) for (const id of Object.keys(p.reactions)) s.reactions[id] = { ...s.reactions[id], ...p.reactions[id] };
      for (const k of Object.keys(p)) if (k !== 'reactions') s[k] = p[k];
      chrome.storage.local.set({ [STORAGE_KEY]: s });
    });
  }
});
