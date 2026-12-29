// 效果器與類別開關（0.25.0）：node test/board.test.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const res = await build({ stdin: { contents: `export { Board } from './src/page/board.js'; export * from './src/lib/categories.js'; export { SOUNDS, SHOTS, FILTERS } from './src/board/index.js'; export { boardSounds } from './src/board/sounds.js'; export { builtinSounds } from './src/effects/sounds.js'; export { defaultSettings } from './src/lib/settings.js'; export { default as reactions } from './src/reactions/index.js';`, resolveDir: '.', loader: 'js' }, bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'error' });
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
console.log('board ok');
