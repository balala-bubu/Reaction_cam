// 效果器與類別開關（0.25.0）：node test/board.test.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const res = await build({ stdin: { contents: `export { Board } from './src/page/board.js'; export * from './src/lib/categories.js'; export { mergeSettings } from './src/lib/settings.js'; export { mergeBackup } from './src/lib/pack.js'; export { makeQuick, MAX_FAVS } from './src/page/quick.js'; export { SOUNDS, SHOTS, FILTERS, COMBOS } from './src/board/index.js'; export { boardSounds } from './src/board/sounds.js'; export { builtinSounds } from './src/effects/sounds.js'; export { defaultSettings } from './src/lib/settings.js'; export { default as reactions } from './src/reactions/index.js';`, resolveDir: '.', loader: 'js' }, bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'error' });
const M = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));

// 每個按鈕都有東西可放；合成音沒有壞值、不爆音
const ctx = { sampleRate: 22050, createBuffer: (c, n, sr) => { const d = new Float32Array(n); return { duration: n / sr, getChannelData: () => d }; } };
for (const s of M.SOUNDS) {
  if (s.needsFile) continue;
  const fn = s.builtin ? M.builtinSounds[s.builtin] : M.boardSounds[s.id];
  assert(fn, '沒有聲音：' + s.id);
  const d = fn(ctx).getChannelData(0); let m = 0, e = 0;
  for (const v of d) { assert(Number.isFinite(v), s.id); m = Math.max(m, Math.abs(v)); e += v * v; }
  assert(m > 0.3 && m <= 1, `${s.id} 峰值 ${m}`); assert(Math.sqrt(e / d.length) > 0.01, s.id + ' 太小聲');
}
for (const s of M.SHOTS) assert(s.draw && s.ms > 0 && (!s.sound || M.builtinSounds[s.sound]), s.id);
for (const f of M.FILTERS) assert(f.draw, f.id);

// 音效：按一下播、再按停；特效時間到自己結束；濾鏡一直開著
let stops = 0;
const b = new M.Board({ ensure: () => ctx, play: (x) => x && { stop() { stops++; } } });
assert(await b.sound('applause')); assert(b.playing.has('applause'));
assert(!(await b.sound('applause'))); assert(!b.playing.has('applause') && stops === 1);
const p = b.sound('rimshot'); b.sound('rimshot'); await p; assert.equal(b.playing.size, 0); // 連點兩下＝取消
b.shot('snow', 0); assert(b.on(5000)); assert(!b.on(10001));
b.setFilter('vhs'); assert(b.on(1e9)); b.setFilter('film'); assert.equal(b.filter.def.id, 'film'); b.setFilter('film'); assert(!b.on(1e9));
assert(!b.hasSound(M.SOUNDS.find((s) => s.id === 'laugh')));

// 類別：每個反應剛好在一類；整類關掉再打開會還原原本的勾選（過一次 JSON）
for (const r of M.reactions) assert.equal(M.CATS.filter((c) => c.ids.includes(r.id)).length, 1, r.id);
let s = M.defaultSettings(); s.reactions.fireworks.enabled = false;
const fx = M.CATS.find((c) => c.id === 'fx');
M.toggleCat(s, fx); s = JSON.parse(JSON.stringify(s));
assert(M.catIsOff(s, fx) && fx.ids.every((id) => s.reactions[id].enabled === false));
M.toggleCat(s, fx);
assert(!M.catIsOff(s, fx) && s.reactions.fireworks.enabled === false && s.reactions.kamehameha.enabled === true);

// 組合鍵：每個零件都存在；一起放、晚一點的照時間、全部停止會取消還沒放的
const refs = new Set([...M.SOUNDS.map((x) => 's:' + x.id), ...M.SHOTS.map((x) => 'x:' + x.id), ...M.FILTERS.map((x) => 'f:' + x.id)]);
for (const c of M.COMBOS) for (const p of c.parts) assert(refs.has(p.ref), c.id + ' ' + p.ref);
b.combo({ id: 't', parts: [{ ref: 's:applause' }, { ref: 'f:vhs' }, { ref: 'x:snow', at: 30 }] });
await new Promise((r) => setTimeout(r, 5));
assert(b.isOn('c:t') && b.isOn('s:applause') && b.isOn('f:vhs') && !b.isOn('x:snow'));
await new Promise((r) => setTimeout(r, 60)); assert(b.isOn('x:snow'));
b.combo({ id: 't', parts: [{ ref: 'f:vhs' }, { ref: 'x:quake', at: 30 }] }); assert(b.isOn('f:vhs')); // 已經開著的濾鏡不會被關掉
b.stopAll(); await new Promise((r) => setTimeout(r, 60)); assert(!b.busy() && !b.isOn('x:quake'));

// 我的最愛：預設的都存在、最多 6 個、刪掉的東西自動跳過、存檔過一次 JSON
let cfg = M.mergeSettings(JSON.parse(JSON.stringify(M.defaultSettings()))), said = '';
const eng = { states: M.reactions.map((r) => ({ r })), active: [], board: b, settings: cfg, fire: () => true };
const q = M.makeQuick({ engine: () => eng, ready: () => true, say: (x) => { said = x; }, store: { get: () => cfg, set: (p) => { cfg = M.mergeSettings(JSON.parse(JSON.stringify({ ...cfg, ...p }))); } } });
assert.equal(q.favs().length, cfg.favs.length);
q.toggleFav('x:snow'); assert(!q.isFav('x:snow') && said.includes('最多'));
q.toggleFav('c:award'); q.toggleFav('x:snow'); assert(q.isFav('x:snow') && q.favs().length === M.MAX_FAVS);
cfg.favs = ['r:kamehameha', 'c:沒有了', 's:right']; assert.deepEqual(q.favs(), ['s:right']); // 要用手比的不能放
assert(q.run('s:right') && !q.run('c:沒有了'));
const old = { combos: [{ id: 'my-1', name: 'a', icon: 'b', parts: [{ ref: 's:right' }] }] };
assert.equal(M.mergeBackup(cfg, old), 1); assert.equal(M.mergeBackup(cfg, old), 0);
assert.deepEqual(M.mergeSettings({ favs: 'x', combos: [null, { id: 'a' }] }).combos, []);
b.stopAll();
console.log('board ok');
