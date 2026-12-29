// 0.23.0 現成手勢、存檔不掉門檻、特效包匯出匯入、存檔合併
import { extract, buildTemplate, match } from '../src/lib/pose-features.js';
import { PRESETS, presetScore, presetTpl } from '../src/lib/preset-gestures.js';
import { makePack, readPack, addItems, mergeBackup } from '../src/lib/pack.js';
import { mergeSettings } from '../src/lib/settings.js';
let fail = 0;
const ok = (name, v) => { if (!v) fail++; console.log(`${v ? 'ok' : 'not ok'} ${name}`); };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// ext＝[拇指, 食指, 中指, 無名指, 小指]；rot 0＝手指朝上（比讚時手掌本身是橫的）
function hand(rot, ext, { flip = 1, x = 0.5, thumbSide = false } = {}) {
  const pts = new Float32Array(63), c = Math.cos(rot), sn = Math.sin(rot), s = 0.12;
  const set = (i, u, v) => { v *= flip; pts[i * 3] = x + (v * c + u * sn) * s; pts[i * 3 + 1] = 0.6 + (v * sn - u * c) * s; };
  set(0, 0, 0); set(1, 0.2, -0.25); set(2, 0.45, -0.45);
  if (!ext[0]) { set(3, 0.7, -0.35); set(4, 0.75, -0.05); } else if (thumbSide) { set(3, 0.55, -0.8); set(4, 0.6, -1.1); } else { set(3, 0.75, -0.65); set(4, 1, -0.85); }
  [[0.95, -0.25], [1, 0], [0.95, 0.2], [0.85, 0.4]].forEach(([u, v], f) => {
    const k = 5 + f * 4; set(k, u, v);
    if (ext[f + 1]) { set(k + 1, u + 0.4, v * 1.2); set(k + 2, u + 0.65, v * 1.4); set(k + 3, u + 0.85, v * 1.6); } else { set(k + 1, u + 0.25, v); set(k + 2, u, v); set(k + 3, u - 0.15, v); }
  });
  return { pts };
}
const fr = (...hands) => ({ hands, aspect: 1 });
const H = Math.PI / 2;
const POSES = {
  thumbUp: hand(H, [1, 0, 0, 0, 0], { thumbSide: true }), thumbDown: hand(H, [1, 0, 0, 0, 0], { thumbSide: true, flip: -1 }),
  victory: hand(0, [0, 1, 1, 0, 0]), three: hand(0, [0, 1, 1, 1, 0]), open: hand(0, [1, 1, 1, 1, 1]), fist: hand(0, [0, 0, 0, 0, 0]),
  '食指朝上': hand(0, [0, 1, 0, 0, 0]), '小指拇指': hand(0, [1, 0, 0, 0, 1]),
};
for (const p of PRESETS) for (const [n, h] of Object.entries(POSES)) {
  const v = presetScore(p.id, fr(h));
  ok(`${p.label}：比 ${n} → ${v.toFixed(2)}`, n === p.id ? v >= 0.7 : v < 0.35);
}
for (const rot of [-0.3, 0.3]) for (const p of PRESETS) {
  const base = p.id.startsWith('thumb') ? H : 0;
  const ext = { thumbUp: [1, 0, 0, 0, 0], thumbDown: [1, 0, 0, 0, 0], victory: [0, 1, 1, 0, 0], three: [0, 1, 1, 1, 0], open: [1, 1, 1, 1, 1], fist: [0, 0, 0, 0, 0] }[p.id];
  const v = presetScore(p.id, fr(hand(base + rot, ext, { thumbSide: base > 0, flip: p.id === 'thumbDown' ? -1 : 1 })));
  ok(`${p.label} 歪 17 度 → ${v.toFixed(2)}`, v >= 0.5);
}
ok('兩手都比 YA 讓給放煙火', presetScore('victory', fr(POSES.victory, hand(0, [0, 1, 1, 0, 0], { x: 0.2 }))) === 0);
ok('一手兩指＋另一手食指讓給極光之門', presetScore('victory', fr(POSES.victory, hand(0, [0, 1, 0, 0, 0], { x: 0.2 }))) === 0);
ok('沒有手＝0', presetScore('open', fr()) === 0);

// 錄好的手勢存進 chrome.storage（等於過一次 JSON）之後要還能用
const act = Array.from({ length: 40 }, (_, i) => extract(fr(hand(0.02 * (i % 5), [0, 1, 0, 0, 1])))), base = Array.from({ length: 30 }, () => extract(fr()));
const { tpl } = buildTemplate(act, base), saved = JSON.parse(JSON.stringify(tpl));
ok('存檔後分數不變', match(saved, act[0]).score >= 0.6 && match(saved, act[0]).score === match(tpl, act[0]).score);
const old = JSON.parse(JSON.stringify(tpl)); delete old.handsRange;
ok('門檻已經丟掉的舊模板也救得回來', match(old, act[0]).score >= 0.6 && match(old, extract(fr(POSES.open))).score < 0.35);

// 特效包
const img = 'data:image/png;base64,AAAA', snd = 'data:audio/mpeg;base64,BBBB';
const s = mergeSettings({ custom: [{ id: 'a', name: '讚', tpl: presetTpl('thumbUp'), mode: 'fly', side: 'left' }, { id: 'b', name: '錄的', tpl: old }], reactions: { a: { image: img, sound: snd, threshold: 0.7 } } });
const pack = JSON.parse(JSON.stringify(makePack(s, null)));
const t = mergeSettings(null), ids = addItems(t, readPack(pack));
ok('匯出再匯入：兩個都在', ids.length === 2 && t.custom[0].side === 'left' && t.reactions[ids[0]].image === img && t.reactions[ids[0]].sound === snd && t.reactions[ids[0]].threshold === 0.7);
ok('匯入的錄製動作可以用', match(t.custom[1].tpl, act[0]).score >= 0.6);
ok('重複匯入不會變兩份', addItems(t, readPack(pack)).length === 0 && t.custom.length === 2);
ok('備份檔也能匯入', readPack({ app: 'reaction-cam', settings: JSON.parse(JSON.stringify(s)) }).length === 2);
ok('別的檔案會擋', throws(() => readPack({ hello: 1 })) && throws(() => readPack(null)) && throws(() => readPack({ app: 'reaction-cam', kind: 'pack', items: [{ tpl: { preset: '__proto__' } }] })));
const bad = readPack({ app: 'reaction-cam', kind: 'pack', items: [{ name: 'x', tpl: { preset: 'fist' }, image: 'https://evil.example/a.png', sound: 'javascript:1', durationMs: 1e9, mode: 'zzz' }] })[0];
ok('怪內容被濾掉', bad.image === null && bad.sound === null && bad.durationMs === 8000 && bad.mode === 'popup');

// 存檔合併
const now = mergeSettings({ custom: [{ id: 'n', name: '新的', tpl: presetTpl('open') }], reactions: { 'rock-eyebrow': { image: 'data:image/png;base64,NEW' } } });
mergeBackup(now, { custom: [{ id: 'a', name: '讚', tpl: presetTpl('thumbUp') }], reactions: { a: { image: img }, 'rock-eyebrow': { image: img, sound: snd } } });
ok('合併：兩邊都留、現在有的不被蓋掉', now.custom.length === 2 && now.reactions.a.image === img && now.reactions['rock-eyebrow'].image.endsWith('NEW') && now.reactions['rock-eyebrow'].sound === snd);
process.exit(fail ? 1 : 0);
