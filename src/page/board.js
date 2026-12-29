// 效果器（0.25.0）：按鈕觸發的音效、特效、濾鏡。跟手勢反應（engine.active）分開算，兩邊不會互搶、可以疊在一起。
import { SOUNDS, SHOTS, FILTERS } from '../board/index.js';
import { boardSounds } from '../board/sounds.js';
import { builtinSounds } from '../effects/sounds.js';

export class Board {
  constructor(mixer, onError = () => {}) {
    this.mixer = mixer; this.onError = onError;
    this.shots = [];       // 正在放的特效 [{ def, start, state }]
    this.filter = null;    // 開著的濾鏡
    this.strength = 1;
    this.playing = new Map(); // 音效 id → 音源
    this.files = {};       // 素材資料夾的音效（dataURL）
    this._buf = new Map();
    this.combos = new Map(); // 正在放的組合鍵 id → { timers, until }
  }

  // ---- 音效：按一下播、播放中再按停止 ----
  hasSound(s) { return !s.needsFile || !!this.files[s.id]; }
  setFiles(files) { this.files = files || {}; }
  async _buffer(s) {
    const url = this.files[s.id], key = url || s.id;
    if (!this._buf.has(key)) {
      const make = async () => {
        if (url) { try { return await this.mixer.decode(url); } catch { if (s.needsFile) return null; } }
        const fn = s.builtin ? builtinSounds[s.builtin] : boardSounds[s.id];
        return fn ? fn(this.mixer.ensure()) : null;
      };
      this._buf.set(key, make());
    }
    return this._buf.get(key);
  }
  async sound(id) {
    if (this.playing.has(id)) { this.stopSound(id); return false; }
    const s = SOUNDS.find((x) => x.id === id);
    if (!s) return false;
    this.playing.set(id, null); // 先佔位，連點兩下才不會疊兩份
    const src = this.mixer.play(await this._buffer(s));
    if (!src) { this.playing.delete(id); return false; }
    if (!this.playing.has(id)) { try { src.stop(); } catch {} return false; } // 解碼途中又按了一下
    this.playing.set(id, src);
    src.onended = () => { if (this.playing.get(id) === src) this.playing.delete(id); };
    return true;
  }
  stopSound(id) { const src = this.playing.get(id); this.playing.delete(id); try { src?.stop(); } catch {} }

  // ---- 特效：同一個再按一次＝重放 ----
  shot(id, now = performance.now()) {
    const def = SHOTS.find((x) => x.id === id);
    if (!def) return false;
    this.shots = [...this.shots.filter((x) => x.def !== def), { def, start: now, state: {} }];
    if (def.sound) this.mixer.play((this._fx ||= {})[def.sound] ||= builtinSounds[def.sound](this.mixer.ensure()));
    return true;
  }

  // ---- 濾鏡：一次一個，再按一次＝關掉 ----
  setFilter(id) {
    const def = FILTERS.find((x) => x.id === id);
    this.filter = !def || this.filter?.def === def ? null : { def, start: performance.now(), state: {} };
  }

  // ---- 組合鍵：好幾個一起放（at＝晚幾毫秒）；再按一次＝重來。濾鏡是「打開」，不會把已經開著的關掉 ----
  combo(def) {
    if (!def) return false;
    this._stopCombo(def.id);
    const play = ({ ref }) => {
      const k = ref[0], id = ref.slice(2);
      if (k === 's') { this.stopSound(id); this.sound(id); }
      else if (k === 'x') this.shot(id);
      else if (k === 'f' && this.filter?.def.id !== id) this.setFilter(id);
    };
    let ms = 1500;
    const timers = [];
    for (const p of def.parts || []) {
      const at = p.at || 0;
      ms = Math.max(ms, at + (SHOTS.find((x) => 'x:' + x.id === p.ref)?.ms || 0));
      if (at) timers.push(setTimeout(() => play(p), at)); else play(p);
    }
    this.combos.set(def.id, { timers, until: performance.now() + ms });
    return true;
  }
  _stopCombo(id) { for (const t of this.combos.get(id)?.timers || []) clearTimeout(t); this.combos.delete(id); }

  // 按鈕要不要亮：ref 見 quick.js
  isOn(ref) {
    const id = ref.slice(2);
    if (ref[0] === 's') return this.playing.has(id);
    if (ref[0] === 'x') return this.shots.some((s) => s.def.id === id);
    if (ref[0] === 'f') return this.filter?.def.id === id;
    return (this.combos.get(id)?.until || 0) > performance.now();
  }
  busy() { return this.playing.size > 0 || this.shots.length > 0 || !!this.filter || [...this.combos.values()].some((c) => c.until > performance.now()); }

  stopAll() { for (const id of [...this.combos.keys()]) this._stopCombo(id); for (const id of [...this.playing.keys()]) this.stopSound(id); this.shots = []; this.filter = null; }

  on(now) {
    if (this.shots.length) this.shots = this.shots.filter((x) => now - x.start < x.def.ms);
    return this.shots.length > 0 || !!this.filter;
  }

  render(ctx, w, h, now, frame) {
    if (this.shots.length) {
      const face = faceAt(frame, w, h);
      for (const x of this.shots) this._safe(x.def.name, () => x.def.draw(ctx, w, h, Math.max(0, now - x.start), x.state, { face }), () => { this.shots = this.shots.filter((y) => y !== x); });
    }
    const f = this.filter;
    if (f && this.strength > 0) this._safe(f.def.name, () => {
      if (!this.g || this.g.canvas.width !== w || this.g.canvas.height !== h) this.g = new OffscreenCanvas(w, h).getContext('2d');
      const g = this.g;
      g.save();
      f.def.draw(g, ctx.canvas, w, h, now - f.start, f.state);
      g.restore();
      ctx.save();
      ctx.globalAlpha = this.strength;
      ctx.drawImage(g.canvas, 0, 0);
      ctx.restore();
    }, () => { this.filter = null; });
  }

  // 出錯不能拖垮攝影機：記下來、關掉那一個
  _safe(name, fn, off) { try { fn(); } catch (e) { this.g = null; off(); this.onError(`效果器「${name}」出錯：${e.message || e}`); console.warn('[reaction-cam] 效果器出錯', e); } }
}

function faceAt(frame, w, h) {
  const p = frame?.face?.pts;
  if (!p) return { x: w / 2, y: h * 0.42, r: h * 0.17 };
  const x1 = p[30] * w, y1 = p[31] * h, x2 = p[456] * w, y2 = p[457] * h; // 額頭 10、下巴 152
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, r: Math.hypot(x2 - x1, y2 - y1) / 2 };
}
