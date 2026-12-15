// 存檔資料夾（0.12.0）：上傳的圖片、音效、自訂動作原本只存在擴充自己的儲存空間，
// 「移除擴充再載入新版」時 Chrome 會把它整個清掉 → 素材不見。
// 現在可以連結電腦上的一個資料夾：每次改動自動寫一份「reaction-cam-存檔.json」進去；
// 重新安裝後選同一個資料夾，一鍵全部找回。只在擴充自己的頁面（試鏡頁、設定頁）用。
import { LEARNING_KEY } from './learning.js';
const DB = 'reaction-cam', STORE = 'kv', KEY = 'saveFolder';
export const FILE = 'reaction-cam-存檔.json';

function idb(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => res(req?.result);
      tx.onerror = () => rej(tx.error);
    };
  });
}
const getHandle = () => idb('readonly', (s) => s.get(KEY)).catch(() => null);
const setHandle = (h) => idb('readwrite', (s) => s.put(h, KEY));

export const supported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

// 狀態：none（沒連結）／ask（連結過，但這次開瀏覽器還要按一次允許）／ok
export async function folderStatus() {
  const h = await getHandle();
  if (!h) return { state: 'none' };
  let p = 'prompt';
  try { p = await h.queryPermission({ mode: 'readwrite' }); } catch {}
  return { state: p === 'granted' ? 'ok' : 'ask', name: h.name };
}

// 要在按鈕的點擊裡呼叫（瀏覽器規定）
export async function linkFolder() {
  const h = await window.showDirectoryPicker({ id: 'reaction-cam', mode: 'readwrite', startIn: 'documents' });
  await setHandle(h);
  return h;
}
export async function allowAgain() {
  const h = await getHandle();
  if (!h) return false;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

// 資料夾裡有沒有之前的存檔（選資料夾之後用）
export async function readBackup(h) {
  try {
    const fh = await h.getFileHandle(FILE);
    const data = JSON.parse(await (await fh.getFile()).text());
    return data?.app === 'reaction-cam' && data.settings ? data : null;
  } catch { return null; }
}

let timer = null, pending = null;
// 改動後 1.5 秒寫一次（連續拖滑桿只寫最後一次）。回傳 Promise<'ok'|'none'|'ask'|'error'>
export function scheduleWrite(settings) {
  pending = settings;
  clearTimeout(timer);
  return new Promise((res) => {
    timer = setTimeout(async () => {
      const h = await getHandle();
      if (!h) return res('none');
      try {
        if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') return res('ask');
        const learning = (await chrome.storage.local.get(LEARNING_KEY))[LEARNING_KEY]; // 0.19.0 學習樣本一起備份
        const fh = await h.getFileHandle(FILE, { create: true });
        const w = await fh.createWritable();
        await w.write(JSON.stringify({ app: 'reaction-cam', version: 1, savedAt: new Date().toISOString(), settings: pending, learning }));
        await w.close();
        res('ok');
      } catch (e) { console.warn('[reaction-cam] 寫入存檔資料夾失敗', e); res('error'); }
    }, 1500);
  });
}
