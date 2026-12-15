// 誤判回饋（0.19.0）：「正確／誤觸／做了沒觸發／撤銷／清除」。Meet 面板和試鏡頁共用這一份。
// 資料流：這裡 → postMessage rc-save-learning → bridge → chrome.storage 的 rcLearning（跟設定分開存）。
import { h } from '../lib/dom.js';
import { msg } from '../lib/ext-id.js';
import { missedFrames, sustained } from '../lib/gesture-history.js';
import { addSample, cleanItems, learnThreshold, makeSample } from '../lib/learning.js';

const ago = (ms) => (ms < 60000 ? `${Math.max(0, Math.round(ms / 1000))} 秒前` : `${Math.floor(ms / 60000)} 分鐘前`);
const post = (type, data) => window.postMessage({ type: msg(type), ...data }, location.origin);

export class Feedback {
  constructor(app) {
    this.app = app; this.items = {}; this.notes = {};
    window.addEventListener('message', (ev) => {
      if (ev.source === window && ev.data?.type === msg('rc-learning')) this.items = cleanItems(ev.data.learning);
    });
    post('rc-want-learning', {});
  }
  get engine() { return this.app.engine; }
  state(id) { return this.engine.states.find((s) => s.r.id === id); }
  name(id) { return (this.state(id)?.r.name || id).split('→')[0].trim(); }
  threshold(id) { return this.engine.cfg(id).threshold ?? 0.5; }
  last(id) { return this.engine.history.last(id, performance.now()); }

  _save(id, item) {
    if (item) this.items[id] = item; else delete this.items[id];
    post('rc-save-learning', { id, item });
  }
  _setThreshold(id, v) {
    if (Math.abs(this.threshold(id) - v) < 0.001) return;
    this.engine.settings.reactions[id] = { ...this.engine.cfg(id), threshold: v };
    post('rc-save-settings', { patch: { reactions: { [id]: { threshold: v } } } });
  }
  _range(id) { return this.state(id)?.r.settings?.find((f) => f.key === 'threshold') || {}; }

  _add(id, kind, frames, holdMs) {
    const st = this.state(id), before = this.threshold(id);
    const item = addSample(this.items[id], makeSample(kind, frames, id, { holdMs, tunable: st.tunable }), before, st);
    if (!st.tunable) { this._save(id, item); return '記下來了。這個反應看的是動作變化，不是分數高低，目前只先收集，還不會自動調整'; }
    const { min, max } = this._range(id);
    const res = learnThreshold({ ...item, current: before, min, max });
    item.applied = res.threshold;
    this._setThreshold(id, res.threshold);
    this._save(id, item);
    const moved = Math.abs(res.threshold - before) > 0.001 ? `門檻 ${before.toFixed(2)} → ${res.threshold.toFixed(2)}` : `門檻維持 ${before.toFixed(2)}`;
    if (res.state === 'overlap') return `記下來了，但誤觸和正確動作的分數差不多，光調門檻分不開（${moved}）。按錯的話可以撤銷`;
    if (res.state === 'limit') return `記下來了（${moved}），但那次誤觸分數很高，可能還會再發生。做對的時候也按幾次「正確」，會更好分辨`;
    return `記下來了，${moved}`;
  }

  // 標記剛剛那次觸發：ok＝正確、否則＝誤觸
  label(g, ok) {
    if (!g || g.label || !this.state(g.id)) return;
    const frames = this.engine.history.clipOf(g);
    if (!frames.length) return this._note(g.id, '那一段已經沒有紀錄了');
    g.label = ok ? 'pos' : 'neg';
    this._note(g.id, this._add(g.id, g.label, frames, g.holdMs));
  }

  freeze() { return this.engine.history.freeze(performance.now()); }
  // 凍結片段裡最像的幾個動作
  candidates(clip) {
    return this.engine.states.filter((st) => st.tunable && this.engine.cfg(st.r.id).enabled !== false)
      .map((st) => ({ id: st.r.id, ratio: sustained(missedFrames(clip, st.r.id), st.r.id).peak / this.threshold(st.r.id) }))
      .filter((c) => c.ratio >= 0.2).sort((a, b) => b.ratio - a.ratio).slice(0, 4).map((c) => c.id);
  }
  missed(id, clip = this.freeze()) {
    const st = this.state(id);
    if (!st) return;
    if (this.engine.cfg(id).enabled === false) return this._note(id, '這個反應是關掉的，先把勾勾打開');
    const frames = missedFrames(clip, id);
    if (!frames.length) return this._note(id, '沒有最近的紀錄：攝影機要開著，做完動作 8 秒內按');
    const hold = this.engine.holdFor(st);
    if (st.tunable) {
      const thr = this.threshold(id), raw = sustained(frames, id).peak, { peak } = sustained(frames, id, hold);
      if (peak >= thr) return this._note(id, `分數其實有到（${peak.toFixed(2)}），是別的效果正在播、剛播完或被其他動作搶先，所以門檻不用調`);
      if (raw >= thr) return this._note(id, `分數有到（${raw.toFixed(2)}），但維持得不夠久，多停一下試試`);
      if (peak < Math.max(0.1, thr * 0.3)) return this._note(id, `最近 8 秒沒看到像這個動作的樣子（最高 ${raw.toFixed(2)}），沒有記錄。請確定手和臉都在畫面裡`);
    }
    this._note(id, this._add(id, 'pos', frames, hold));
  }

  undo(id) {
    const item = this.items[id];
    if (!item) return;
    const samples = item.samples.slice(0, -1);
    for (const g of this.engine.history.triggers) if (g.id === id) g.label = null;
    this._restore(id, item, samples, '已撤銷上一筆');
  }
  clear(id) { if (this.items[id]) this._restore(id, this.items[id], [], '已清除這個反應的學習資料'); }
  forget(id) { if (this.items[id]) this._save(id, null); } // 自訂動作被刪掉：不要再寫門檻回設定
  _restore(id, item, samples, text) {
    const st = this.state(id);
    let thr = this.threshold(id);
    // 使用者後來自己拉過滑桿 → 不要蓋掉他拉的
    if (st?.tunable && Math.abs(item.applied - thr) <= 0.001) {
      thr = learnThreshold({ base: item.base, samples, current: thr, ...this._limits(id) }).threshold;
      this._setThreshold(id, thr);
    }
    this._save(id, samples.length ? { ...item, applied: thr, samples } : null);
    this._note(id, `${text}，門檻 ${thr.toFixed(2)}`);
  }
  _limits(id) { const { min, max } = this._range(id); return { min, max }; }

  _note(id, text) { this.notes[id] = { text, at: performance.now() }; return text; }
  note(id) { const n = this.notes[id]; return n && performance.now() - n.at < 20000 ? n.text : ''; }
  summary(id) {
    const it = this.items[id];
    if (!it) return '';
    const n = (k) => it.samples.filter((s) => s.k === k).length;
    return `學過：正確 ${n('pos')}、誤觸 ${n('neg')}` + (Math.abs(it.applied - it.base) > 0.001 ? ` · 門檻 ${it.base.toFixed(2)} → ${it.applied.toFixed(2)}` : '');
  }
}

const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

// 剛剛觸發的是哪個＋正確／誤觸；做了沒觸發 → 選是哪個動作。id 有給＝只管那一個反應（展開的細節、試鏡頁）
export function feedbackBox(fb, id = null) {
  const cls = 'ghost'; // 試鏡頁的按鈕樣式；Meet 面板有自己的 button 樣式
  let g = null, noteId = id;
  const title = h('div', { class: 'fbt' });
  const mark = (ok) => () => { if (g) { noteId = g.id; fb.label(g, ok); update(); } };
  const yes = h('button', { class: cls, onclick: mark(true) }, '✅ 正確');
  const no = h('button', { class: cls, onclick: mark(false) }, '❌ 誤觸');
  const pick = h('div', { class: 'btns fbpick' });
  const miss = h('button', { class: cls, onclick: () => {
    if (id) { fb.missed(id); update(); return; }
    const clip = fb.freeze(), ids = fb.candidates(clip);
    const done = () => pick.replaceChildren();
    pick.replaceChildren(h('span', { class: 'fbs' }, ids.length ? '剛剛做的是哪個？' : '最近 8 秒沒看到像的動作。可以展開下面那個反應再按'),
      ...ids.map((x) => h('button', { class: cls, onclick: () => { noteId = x; fb.missed(x, clip); done(); update(); } }, fb.name(x))),
      h('button', { class: cls, onclick: done }, '取消'));
  } }, '⚠️ 做了沒觸發');
  const undo = h('button', { class: cls, onclick: () => { if (noteId) { fb.undo(noteId); update(); } } }, '↩️ 撤銷');
  const clear = id ? h('button', { class: cls, onclick: () => { fb.clear(id); update(); } }, '🔄 清除學習') : null;
  const sum = h('div', { class: 'fbs' }), note = h('div', { class: 'msg' });
  const el = h('div', { class: 'fb' }, title, h('div', { class: 'btns' }, yes, no, miss, undo, clear), pick, sum, note);
  function update() {
    g = fb.last(id);
    setText(title, g ? `剛剛觸發${id ? '' : '：' + fb.name(g.id)}（${ago(performance.now() - g.t)}）${g.label ? (g.label === 'pos' ? ' ✅' : ' ❌') : ''}` : id ? '最近沒有觸發' : '剛剛觸發：還沒有');
    yes.disabled = no.disabled = !g || !!g.label;
    const t = id || noteId;
    undo.disabled = !t || !fb.items[t];
    if (clear) clear.disabled = !fb.items[id];
    setText(sum, t ? fb.summary(t) : '');
    setText(note, t ? fb.note(t) : '');
  }
  update();
  return { el, update };
}
