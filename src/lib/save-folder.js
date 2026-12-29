// 存檔資料夾（0.12.0）：上傳的圖片、音效、自訂動作原本只存在擴充自己的儲存空間，
// 「移除擴充再載入新版」時 Chrome 會把它整個清掉 → 素材不見。
// 現在可以連結電腦上的一個資料夾：每次改動自動寫一份「reaction-cam-存檔.json」進去；
// 重新安裝後選同一個資料夾，一鍵全部找回。只在擴充自己的頁面（試鏡頁、設定頁）用。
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
export const folderHandle = () => getHandle();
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

// 要寫的內容比資料夾裡的少了自訂動作 → 先把舊的留一份「上一份」，刪錯或被清空都救得回來
export const PREV = 'reaction-cam-存檔-上一份.json';
async function write(h, name, data) {
  const w = await (await h.getFileHandle(name, { create: true })).createWritable();
  await w.write(JSON.stringify(data));
  await w.close();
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
        const old = await readBackup(h);
        if (old && (old.settings.custom || []).some((c) => !(pending.custom || []).some((x) => x.id === c.id))) await write(h, PREV, old);
        await write(h, FILE, { app: 'reaction-cam', version: 1, savedAt: new Date().toISOString(), settings: pending });
        res('ok');
      } catch (e) { console.warn('[reaction-cam] 寫入存檔資料夾失敗', e); res('error'); }
    }, 1500);
  });
}
