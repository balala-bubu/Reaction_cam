// 「素材」資料夾：使用者把圖片、音效直接放進擴充資料夾的 素材/ 裡，擴充會自動讀取。
// 檔名用反應的 asset 名稱（例如 挑眉.jpg、挑眉.mp3）或反應 id（rock-eyebrow.jpg）。
// 優先順序：設定頁上傳的 > 素材資料夾的。素材資料夾的內容永遠不寫進 chrome.storage，
// 所以就算儲存空間被清掉（換 ID、移除重裝），只要資料夾還在，圖片就還在。
import reactions from '../reactions/index.js';

// 大小寫都接受（Mac 拍的照片常常是 .JPG、.PNG）
const lowerUpper = (a) => a.flatMap((e) => [e, e.toUpperCase()]);
export const EXTS = { image: lowerUpper(['jpg', 'jpeg', 'png', 'webp', 'gif']), audio: lowerUpper(['mp3', 'wav', 'm4a', 'ogg']) };
const cache = new Map(); // `${名稱}.${副檔名}` → Promise<dataURL | null>

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

function tryFile(file) {
  if (!cache.has(file)) {
    cache.set(file, fetch(chrome.runtime.getURL('素材/' + file))
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b && b.size ? toDataUrl(b) : null))
      .catch(() => null));
  }
  return cache.get(file);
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
  return out;
}
