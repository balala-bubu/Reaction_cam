// 特效包（0.23.0）：把自訂動作（動作＋圖片＋音效＋呈現方式）存成一個檔案，傳給朋友就能加進去。
// 檔案可能是別人給的 → 每個欄位都檢查過才收，只收認得的東西。
import { PRESETS, presetTpl } from './preset-gestures.js';
import { CUSTOM_MODES, newCustomId } from './custom.js';
import { handsRange } from './pose-features.js';

const MAX_ITEMS = 50, MAX_DATA = 12e6;
const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const media = (v, type) => (typeof v === 'string' && v.length <= MAX_DATA && new RegExp(`^data:${type}/[\\w.+-]+(;[\\w=.+-]+)*;base64,[A-Za-z0-9+/=]+$`).test(v) ? v : null);

function cleanTpl(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.preset) return PRESETS.some((p) => p.id === t.preset) ? presetTpl(t.preset) : null;
  const out = {};
  const range = (g) => (Number.isFinite(g.near) && Number.isFinite(g.far) && g.far > g.near ? { near: g.near, far: g.far } : null);
  if (t.hands) {
    const r = range(handsRange(t));
    if (!r || !Array.isArray(t.hands) || t.hands.length < 1 || t.hands.length > 2) return null;
    if (!t.hands.every((h) => nums(h?.shape, 42) && Number.isFinite(h.ang) && (h.pos == null || nums(h.pos, 2)))) return null;
    out.hands = t.hands.map((h) => ({ shape: h.shape, pos: h.pos || null, ang: h.ang }));
    out.handsRange = r;
  }
  if (t.face) {
    const r = range(t.face), dims = t.face.dims;
    if (!r || !Array.isArray(dims) || !dims.length || dims.length > 18 || !dims.every((d) => nums(d, 2) && Number.isInteger(d[0]) && d[0] >= 0 && d[0] < 18)) return null;
    out.face = { dims, ...r };
  }
  if (t.pose) {
    const r = range(t.pose);
    if (!r || !nums(t.pose.v, 8)) return null;
    out.pose = { v: t.pose.v, ...r };
  }
  out.uses = ['hands', 'face', 'pose'].filter((k) => out[k]);
  if (!out.uses.length) return null;
  out.handCount = out.hands?.length || 0;
  return out;
}

export function makePack(settings, ids) {
  const items = (settings.custom || []).filter((c) => !ids || ids.includes(c.id)).map((c) => {
    const r = settings.reactions[c.id] || {};
    return { name: c.name, tpl: cleanTpl(c.tpl), mode: c.mode, size: c.size, durationMs: c.durationMs, side: c.side, quality: c.quality,
      threshold: r.threshold, image: r.image || null, imageView: r.imageView || null, sound: r.sound || null };
  });
  return { app: 'reaction-cam', kind: 'pack', version: 1, items };
}

// 檔案內容 → 檢查過的項目。備份檔（整份設定）也收，只取裡面的自訂動作。
export function readPack(data) {
  if (data?.app !== 'reaction-cam') throw new Error('這不是 Reaction Cam 的特效包');
  const raw = data.kind === 'pack' ? data.items : data.settings?.custom ? makePack({ reactions: {}, ...data.settings }).items : null;
  if (!Array.isArray(raw)) throw new Error('檔案裡沒有自訂特效');
  const items = [];
  for (const x of raw.slice(0, MAX_ITEMS)) {
    const tpl = cleanTpl(x?.tpl); if (!tpl) continue;
    const v = x.imageView;
    items.push({
      name: String(x.name || '自訂動作').slice(0, 20), tpl,
      mode: CUSTOM_MODES.some((m) => m.id === x.mode) ? x.mode : 'popup',
      size: num(x.size, 0.2, 1, 0.6), durationMs: num(x.durationMs, 1000, 8000, 2200),
      side: ['left', 'right', 'bottom'].includes(x.side) ? x.side : 'right',
      quality: tpl.preset ? null : num(x.quality, 0, 1, null),
      threshold: num(x.threshold, 0.2, 0.95, 0.5), image: media(x.image, 'image'), sound: media(x.sound, 'audio'),
      imageView: v && [v.zoom, v.x, v.y].every(Number.isFinite) ? { fit: v.fit === 'cover' ? 'cover' : 'contain', zoom: num(v.zoom, 0.3, 4, 1), x: v.x, y: v.y } : null,
    });
  }
  if (!items.length) throw new Error('檔案裡沒有可以用的自訂特效');
  return items;
}

const same = (s, a) => (s.custom || []).some((c) => c.name === a.name && JSON.stringify(cleanTpl(c.tpl)) === JSON.stringify(a.tpl) && (s.reactions[c.id]?.image || null) === a.image && (s.reactions[c.id]?.sound || null) === a.sound);

// 加進設定（直接改 s）。一模一樣的不重複加。回傳新增的 id。
export function addItems(s, items) {
  const ids = [];
  s.custom ||= [];
  for (const it of items) {
    if (same(s, it)) continue;
    const { threshold, image, imageView, sound, ...c } = it, id = newCustomId();
    s.custom.push({ id, ...c, warn: [] });
    s.reactions[id] = { enabled: true, threshold, image, sound, ...(imageView ? { imageView } : {}) };
    ids.push(id);
  }
  return ids;
}

// 存檔資料夾裡的舊存檔併進現在的設定：現在有的不動，只補缺的（重裝後找回、兩台電腦共用一個資料夾都適用）。
export function mergeBackup(s, old) {
  const have = new Set((s.custom || []).map((c) => c.id));
  s.custom ||= [];
  let n = 0;
  for (const c of old.custom || []) {
    if (!c?.id || !c.tpl || have.has(c.id)) continue;
    s.custom.push(c); s.reactions[c.id] = { ...(old.reactions?.[c.id] || {}) }; n++;
  }
  for (const [id, r] of Object.entries(old.reactions || {})) {
    const cur = s.reactions[id]; if (!cur || !r) continue;
    for (const [k, v] of Object.entries(r)) if (typeof v === 'string' && v.startsWith('data:') && !cur[k]) { cur[k] = v; if (r[k + 'View']) cur[k + 'View'] = r[k + 'View']; n++; }
  }
  // 自己組的組合鍵（0.26.0）
  const combos = new Set((s.combos || []).map((c) => c.id));
  for (const c of Array.isArray(old.combos) ? old.combos : []) if (c?.id && Array.isArray(c.parts) && !combos.has(c.id)) { s.combos = [...(s.combos || []), c]; n++; }
  return n;
}
