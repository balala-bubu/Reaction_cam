// 設定的結構與預設值。popup、bridge、page 共用。
// 每個反應的設定放在 reactions[反應id] 底下，由反應檔案裡的 settings 欄位決定有哪些項。
import reactions from '../reactions/index.js';

export const STORAGE_KEY = 'rcSettings';

// 沿用舊滑桿的儲存值；250 對應各動作原訂時間的 1 倍。
export const HOLD_BASE_MS = 250;
export const holdScale = (settings) => (settings?.holdMs ?? HOLD_BASE_MS) / HOLD_BASE_MS;

// 誰寫的（0.23.0）：每個頁面寫入時蓋上自己的章，onChanged 收到自己的就略過，別人的一定要拿來用。
// 以前用計數器（selfSave++）：內容沒變時 Chrome 不會通知 → 計數器對不上 → 漏接別頁的更新，
// 設定頁之後一存檔就用舊資料把剛錄好的自訂動作蓋掉。
const PAGE = Math.random().toString(36).slice(2);
let stampN = 0;
export const stamp = (s) => { s._by = PAGE; s._n = ++stampN; return s; };
export const isMine = (s) => s?._by === PAGE;

export function defaultSettings() {
  const s = {
    enabled: true,      // 總開關
    detectionWidth: 'auto', // 固定寬度或自動調整
    handCadence: 'auto',
    previewSkeleton: false,
    showDock: true,     // 0.25.0 Meet 畫面旁的小圓鈕控制台（只有你看得到）
    showDebug: false,   // Meet 畫面右上角的除錯面板（只有你看得到；0.25.0 起預設關，從控制台的「進階面板」打開）
    mixAudio: true,     // 把音效混進麥克風，讓會議裡的人也聽到
    sfxVolume: 1,       // 0.12.5 音效總音量（別人聽到的、自己聽到的都會跟著變；1 = 原本大小）
    mirror: false,      // 0.12.5 試鏡頁畫面鏡像顯示（只改顯示，傳出去的畫面不變）
    previewBrightness: 1.15, // 0.15.0 試鏡頁畫面亮度（只改試鏡頁的顯示，傳到 Meet 的畫面不變；使用者說試鏡畫面有點暗）
    monitorVolume: 0.6, // 自己喇叭聽到的音效音量（0 = 只給別人聽）
    holdMs: HOLD_BASE_MS,
    reactions: { armor: { enabled:true, body:116, head:110 } },
    favs: ['c:award', 'c:hero', 'c:reveal', 's:rimshot', 'c:cold', 'r:rock-eyebrow'], // 0.26.0 我的最愛（page/quick.js 的代號），順序＝Alt+1～6
    combos: [],         // 0.26.0 自己組的組合鍵 [{ id, icon, name, parts: [{ ref, at }] }]
    custom: [],         // 0.12.0 自訂動作（lib/custom.js）
  };
  for (const r of reactions) {
    s.reactions[r.id] = { enabled: true };
    for (const f of r.settings || []) s.reactions[r.id][f.key] = f.default ?? null;
  }
  return s;
}

// 把舊版設定補齊成新版（新增反應時不會丟掉已上傳的素材）
export function mergeSettings(saved) {
  const d = defaultSettings();
  if (!saved) return d;
  const out = { ...d, ...saved, reactions: { ...d.reactions } };
  for (const id of Object.keys(d.reactions)) out.reactions[id] = { ...d.reactions[id], ...(saved.reactions?.[id] || {}) };
  // 自訂動作的設定（圖片、音效、門檻）也要留著
  for (const k of ['favs', 'combos']) if (!Array.isArray(out[k])) out[k] = d[k];
  out.favs = out.favs.filter((x) => typeof x === 'string');
  out.combos = out.combos.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.parts) && c.parts.every((p) => typeof p?.ref === 'string'));
  out.custom = Array.isArray(saved.custom) ? saved.custom : [];
  for (const c of out.custom) out.reactions[c.id] = { enabled: true, threshold: 0.5, image: null, sound: null, ...(saved.reactions?.[c.id] || {}) };
  return out;
}
