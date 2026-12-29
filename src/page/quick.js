// 我的最愛＋快捷鍵＋組合鍵（0.26.0）。Meet 控制台和試鏡頁共用。
// 每個能按的東西用一個代號：r:反應 s:音效 x:特效 f:濾鏡 c:組合鍵，例如 'r:fireworks'、'c:award'。
// store：{ get() → 設定, set(patch) 存檔 }；ready(kind)：放之前檢查（沒開鏡頭等），回傳 false 就不放。
import { SOUNDS, SHOTS, FILTERS, COMBOS } from '../board/index.js';
import { effects } from '../effects/index.js';
import { ICON, splitName } from '../lib/categories.js';
import { presetOf } from '../lib/preset-gestures.js';
import { h } from '../lib/dom.js';

export const MAX_FAVS = 6;
// 要跟著手的（持續型）按鈕代替不了手
export const playable = (r) => !effects[r.effect.type]?.continuous;
export const shortName = (t) => t.split(/[（／＋]/)[0].trim();
export const allCombos = (s) => [...COMBOS, ...(s?.combos || [])];

export const QUICK_CSS = `
.favs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
.fav{position:relative;min-width:0}
.fav .go{display:flex;flex-direction:column;align-items:center;width:100%;height:56px;padding:5px 2px 3px;border:0;border-radius:12px;background:var(--bg);color:var(--ink);font:inherit;cursor:pointer;transition:transform .1s}
.fav .go:hover{box-shadow:0 0 0 2px var(--tint)}.fav .go:active{transform:scale(.93)}
.fav .go b{height:28px;font-size:22px;line-height:28px;font-weight:400;white-space:nowrap}
.fav .go b.two{font-size:16px}
.fav .go b img{width:36px;height:28px;border-radius:6px;object-fit:cover;display:block}
.fav .go span{max-width:100%;font-size:11px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fav.on .go{box-shadow:0 0 0 2px var(--main)}
.fav i{position:absolute;left:3px;top:2px;font-style:normal;font-size:10px;line-height:1.4;color:var(--muted);pointer-events:none}
.fav .rm{position:absolute;top:-5px;right:-4px;width:20px;height:20px;padding:0;border:2px solid #fff;border-radius:50%;background:#5A5F78;color:#fff;font-size:10px;line-height:1;cursor:pointer;opacity:0}
.fav:hover .rm,.fav .rm:focus-visible{opacity:1}
@media (hover:none){.fav .rm{opacity:1}}
.fav.none{height:56px;border:2px dashed var(--line);border-radius:12px}
.star{border:0;background:none;padding:0;width:26px;height:26px;font-size:16px;line-height:26px;color:#9a9eb0;cursor:pointer}
.star.on{color:#E39A00}.star:hover{color:#E39A00}
`;

export function makeQuick({ engine, store, ready, say }) {
  // 代號 → { icon, img, name, kind }；東西已經被刪掉就回傳 null
  function info(ref) {
    const [k, id] = [ref[0], ref.slice(2)], s = store.get();
    if (k === 'r') {
      const r = engine()?.states.find((x) => x.r.id === id)?.r;
      if (!r || !playable(r)) return null;
      const cust = r.custom && (s.custom || []).find((c) => c.id === id);
      return { kind: 'shot', icon: ICON[id] || presetOf(cust?.tpl)?.icon || '✨', img: engine().settings?.reactions?.[id]?.image, name: cust ? r.name : shortName(splitName(r).result) };
    }
    const d = ({ s: SOUNDS, x: SHOTS, f: FILTERS, c: allCombos(s) }[k] || []).find((x) => x.id === id);
    return d ? { kind: k === 's' ? 'sound' : 'shot', icon: d.icon, name: d.name } : null;
  }
  function run(ref) {
    const e = engine(), i = info(ref), id = ref.slice(2);
    if (!e || !i || !ready(i.kind)) return false;
    if (ref[0] === 'r') { if (e.fire(id)) return true; say('正在播放中，等它結束再按'); return false; }
    if (ref[0] === 's') {
      const d = SOUNDS.find((x) => x.id === id);
      if (!e.board.hasSound(d)) { say(`「${d.name}」還沒有聲音檔，請放進素材資料夾`); return false; }
      e.board.sound(id);
    }
    else if (ref[0] === 'x') e.board.shot(id);
    else if (ref[0] === 'f') e.board.setFilter(id);
    else e.board.combo(allCombos(store.get()).find((c) => c.id === id));
    return true;
  }
  function isOn(ref) {
    const e = engine(), id = ref.slice(2); if (!e) return false;
    return ref[0] === 'r' ? e.active.some((a) => a.st.r.id === id) : e.board.isOn(ref);
  }

  // ---- 我的最愛 ----
  const favs = () => (store.get()?.favs || []).filter((x) => info(x)).slice(0, MAX_FAVS);
  const isFav = (ref) => favs().includes(ref);
  function toggleFav(ref) {
    const list = favs();
    if (list.includes(ref)) store.set({ favs: list.filter((x) => x !== ref) });
    else if (list.length >= MAX_FAVS) { say(`我的最愛最多 ${MAX_FAVS} 個，先拿掉一個`); return; }
    else { store.set({ favs: [...list, ref] }); say(`加進我的最愛，快捷鍵 Alt+${list.length + 1}（Mac 是 ⌥${list.length + 1}）`); }
  }
  function star(ref) {
    const on = isFav(ref), n = info(ref)?.name || '';
    const b = h('button', { class: 'star' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': `${n}：我的最愛`, title: on ? '從我的最愛拿掉' : '加進我的最愛' }, on ? '★' : '☆');
    b.dataset.ref = ref;
    b.onclick = (ev) => { ev.stopPropagation(); toggleFav(ref); };
    return b;
  }
  function syncStar(b) { const on = isFav(b.dataset.ref); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; b.setAttribute('aria-pressed', String(on)); b.title = on ? '從我的最愛拿掉' : '加進我的最愛'; }

  // 一排最愛的按鈕；blanks＝空的格子也畫出來
  function bar(blanks = true) {
    const el = h('div', { class: 'favs', role: 'group', 'aria-label': '我的最愛' });
    let sig = '';
    const update = () => {
      const list = favs(), items = list.map(info), now = JSON.stringify(items.map((i, n) => [list[n], i.name, i.icon, i.img?.length]));
      if (now !== sig) {
        sig = now;
        el.replaceChildren(...list.map((ref, n) => {
          const i = items[n], pic = i.img ? h('img', { src: i.img, alt: '' }) : i.icon;
          if (i.img) pic.onerror = () => pic.replaceWith(i.icon);
          const box = h('div', { class: 'fav' },
            h('button', { class: 'go', type: 'button', title: `${i.name}（Alt+${n + 1}／⌥${n + 1}）`, onclick: () => { run(ref); update(); } }, h('b', { class: ref.startsWith('c:my-') ? 'two' : null }, pic), h('span', {}, i.name)), h('i', {}, String(n + 1)),
            h('button', { class: 'rm', type: 'button', title: '從我的最愛拿掉', 'aria-label': `把${i.name}從我的最愛拿掉`, onclick: () => toggleFav(ref) }, '✕'));
          box.dataset.ref = ref;
          return box;
        }), ...(blanks ? Array.from({ length: MAX_FAVS - list.length }, () => h('div', { class: 'fav none', title: '按卡片上的 ☆ 加進來' })) : []));
      }
      for (const b of el.children) if (b.dataset.ref) b.classList.toggle('on', isOn(b.dataset.ref));
    };
    update();
    return { el, update };
  }

  // ---- 快捷鍵：Alt（Mac 是 Option）+ 1～6 ----
  // 看實體按鍵（ev.code）：Mac 的 Option+1 打出來是「¡」。搶在 Meet 前面處理（capture）。
  function hotkeys(enabled, after = () => {}) {
    const fn = (ev) => {
      const m = /^(?:Digit|Numpad)([1-6])$/.exec(ev.code || '');
      if (!m || !ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || !enabled()) return;
      const ref = favs()[m[1] - 1];
      if (!ref) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (!ev.repeat) after(run(ref));
    };
    window.addEventListener('keydown', fn, true);
    return () => window.removeEventListener('keydown', fn, true);
  }
  const tryCombo = (c) => { if (ready('shot')) engine()?.board.combo(c); };
  return { info, run, tryCombo, isOn, favs, isFav, toggleFav, star, syncStar, bar, hotkeys, store };
}
