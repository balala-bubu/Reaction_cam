// 建置標記與版本（建置時由 scripts/build.mjs 填入）。
// EXT_ID 是「這個專案」的固定標記（由 manifest key 算出，等於全新安裝時的擴充 ID），
// 只用來替訊息名稱、元素 id 加上前綴，讓裝了兩份（例如舊版沒移除）也不會互相接錯。
// 注意：不要拿它去比對 chrome.runtime.id —— 覆蓋資料夾更新時，Chrome 可能沿用舊的擴充 ID。
/* global __EXT_ID__, __VERSION__ */
export const EXT_ID = typeof __EXT_ID__ !== 'undefined' ? __EXT_ID__ : 'dev';
export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';
export const msg = (name) => `${name}:${EXT_ID}`;
