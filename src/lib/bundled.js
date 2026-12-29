// 「素材」資料夾：使用者把圖片、音效直接放進擴充資料夾的 素材/ 裡，擴充會自動讀取。
// 檔名用反應的 asset 名稱（例如 挑眉.jpg、挑眉.mp3）或反應 id（rock-eyebrow.jpg）。
// 優先順序：設定頁上傳的 > 素材資料夾的。素材資料夾的內容永遠不寫進 chrome.storage，
// 所以就算儲存空間被清掉（換 ID、移除重裝），只要資料夾還在，圖片就還在。
import reactions from '../reactions/index.js';
import { SOUNDS } from '../board/index.js';

// 大小寫都接受（Mac 拍的照片常常是 .JPG、.PNG）
const lowerUpper = (a) => a.flatMap((e) => [e, e.toUpperCase()]);
export const EXTS = { image: lowerUpper(['jpg', 'jpeg', 'png', 'webp', 'gif']), audio: lowerUpper(['mp3', 'wav', 'm4a', 'ogg']) };
const cache = new Map(); // `${名稱}.${副檔名}` → Promise<dataURL | null>

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

// 0.16.1 網站版（GitHub Pages）：以前每次載入會把每個反應的每種副檔名都試一次（上千個請求，大多 404），
// 被 GitHub Pages 擋成「Rate limit exceeded」→ 建置時產生 素材/清單.json，網站版只抓清單上有的檔案。
// 擴充版讀的是本機檔案，不受限制，照舊逐一試（使用者可以直接把檔案丟進資料夾）。
// 0.20.1 擴充自己的頁面可以直接列出資料夾裡有什麼，不用上千次試讀；Meet 裡沒有這個 API → null＝照舊逐一試。
function packageList() {
  const api = globalThis.chrome?.runtime?.getPackageDirectoryEntry;
  if (!api) return Promise.resolve(null);
  return new Promise((res) => {
    const names = new Set(), fail = () => res(null);
    setTimeout(fail, 1500);
    try {
      chrome.runtime.getPackageDirectoryEntry((root) => root.getDirectory('素材', {}, (dir) => {
        const rd = dir.createReader();
        const next = () => rd.readEntries((es) => { if (!es.length) return res(names); for (const e of es) names.add(key(e.name)); next(); }, fail);
        next();
      }, fail));
    } catch { fail(); }
  });
}
const key = (n) => n.normalize('NFC').toLowerCase(); // Mac 檔名可能是拆開的 Unicode
let listP = null;
function fileList() {
  if (typeof __WEB__ === 'undefined' || !__WEB__) return (listP ||= packageList());
  listP ||= fetch(chrome.runtime.getURL('素材/清單.json')).then((r) => (r.ok ? r.json() : [])).then((a) => new Set(a.map(key))).catch(() => new Set());
  return listP;
}

function tryFile(file) {
  if (!cache.has(file)) {
    cache.set(file, fileList().then((list) => (list && !list.has(key(file)) ? null : fetchFile(file))));
  }
  return cache.get(file);
}
function fetchFile(file) {
  return fetch(chrome.runtime.getURL('素材/' + file))
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b && b.size ? toDataUrl(b) : null))
    .catch(() => null);
}

// 回傳 { data, file }（找不到就 null）
export async function findBundledFile(r, field) {
  const exts = EXTS[field.type];
  if (!exts) return null;
  // 同一個反應有第二個音效（例如 響指回來.mp3）：欄位的 assetSuffix 接在名稱後面
  const sfx = field.assetSuffix || '';
  // 欄位有自己的素材名（assetName，例如龜派氣功的 發射.mp3）就直接用那個名字
  const names = field.assetName ? [field.assetName, r.id + '-' + field.key] : sfx ? [r.asset && r.asset + sfx, r.id + '-' + field.key] : [r.asset, r.id];
  for (const name of names.filter(Boolean)) {
    const files = exts.map((e) => `${name}.${e}`);
    const hits = await Promise.all(files.map(tryFile));
    const i = hits.findIndex(Boolean);
    if (i >= 0) return { data: hits[i], file: files[i] };
  }
  return null;
}
export async function findBundled(r, field) { return (await findBundledFile(r, field))?.data || null; }

// 回傳一份「補上素材資料夾內容」的設定（不改動傳入的物件）
export async function withBundled(settings) {
  const out = { ...settings, reactions: { ...settings.reactions } };
  await Promise.all(reactions.map(async (r) => {
    const c = { ...(out.reactions[r.id] || {}) };
    for (const f of r.settings || []) {
      if ((f.type === 'image' || f.type === 'audio') && !c[f.key]) {
        const d = await findBundled(r, f);
        if (d) { c[f.key] = d; (c._fromFolder ||= {})[f.key] = true; }
      }
    }
    out.reactions[r.id] = c;
  }));
  // 效果器的音效（掌聲.mp3 …）：只放在 boardFiles 給頁面用，不寫進儲存空間
  out.boardFiles = {};
  await Promise.all(SOUNDS.map(async (s) => { const d = await findBundled({ id: 'board-' + s.id, asset: s.asset }, { key: 'sound', type: 'audio' }); if (d) out.boardFiles[s.id] = d; }));
  return out;
}
