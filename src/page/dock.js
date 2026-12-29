// Meet 控制台（0.25.0）：畫面旁邊的小圓鈕，點開可以開關、直接播放每個特效，還有「效果器」。只有你自己看得到。
// 外觀跟試鏡頁一致（分類、卡片、勾勾、類別開關），設定也是同一份：這裡改，試鏡頁和設定頁跟著變。
import { h, css } from '../lib/dom.js';
import { msg } from '../lib/ext-id.js';
import { CATS, ICON, splitName, catIsOff, toggleCat } from '../lib/categories.js';
import { presetOf } from '../lib/preset-gestures.js';
import { boardUI, BOARD_CSS } from './board-ui.js';
import { makeQuick, playable, shortName, QUICK_CSS } from './quick.js';

const DOCK_CSS = `
:host{all:initial}
*{box-sizing:border-box}
.root{--ink:#23263A;--muted:#5A5F78;--card:#fff;--line:rgba(35,38,58,.12);--main:#1F6AE8;--bg:#FFF4D6;--tint:#FFC93C;
  font:14px/1.5 "Fredoka",system-ui,-apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;color:var(--ink)}
.root.cat-fx{--bg:#EEF4FF;--tint:#9DBEFF}.root.cat-person{--bg:#FFEAE6;--tint:#FF9B8C}.root.cat-custom{--bg:#F0F1F6;--tint:#C3C7D6}.root.cat-board{--bg:#E4F7EC;--tint:#7FD3A2}
button{font:inherit;color:inherit;cursor:pointer}
.fab{position:fixed;width:52px;height:52px;border:3px solid #fff;border-radius:50%;padding:0;background:#2F7BFF;box-shadow:0 4px 16px rgba(0,0,0,.35);touch-action:none;transition:transform .15s}
.fab:hover{transform:scale(1.07)}.fab.off{background:#8b8f9f}
.fab svg{display:block;width:100%;height:100%}
.fab:focus-visible,.dock button:focus-visible{outline:3px solid rgba(47,123,255,.5);outline-offset:2px}
.dock{position:fixed;display:flex;flex-direction:column;width:384px;max-width:calc(100vw - 24px);height:min(620px,calc(100vh - 24px));background:#fff;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.38);overflow:hidden}
.dock[hidden]{display:none}
.cats{display:flex;align-items:center;justify-content:space-between;padding:10px 8px 0}
.arrow{border:0;background:transparent;font-size:28px;line-height:1;padding:6px 14px;border-radius:10px}
.arrow:hover{background:rgba(47,123,255,.1)}
.title{text-align:center}.title small{display:block;font-size:12px;color:var(--muted);line-height:1.2}.title span{font-size:21px;font-weight:700;line-height:1.3}
.dots{display:flex;justify-content:center;gap:2px;margin:2px 0 8px}
.dots button{border:0;background:none;padding:6px 3px}
.dots i{display:block;width:6px;height:6px;border-radius:3px;background:var(--tint);transition:width .2s}
.dots .on i{width:18px;background:var(--main)}
.sw{display:flex;align-items:center;gap:8px;border:0;background:none;padding:4px 0;font-size:13px;font-weight:600;text-align:left}
.sw i{position:relative;width:36px;height:21px;border-radius:11px;background:var(--main);transition:background .2s;flex:none}
.sw i::after{content:'';position:absolute;top:3px;left:18px;width:15px;height:15px;border-radius:50%;background:#fff;transition:left .2s}
.sw[aria-checked=false] i{background:#C9C7BE}.sw[aria-checked=false] i::after{left:3px}
.catsw{align-self:center;margin-bottom:4px}.cat-board .catsw{display:none}
.body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px 14px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 10px}
.grid.cat-off .play{opacity:.55}
.card{position:relative}
.play{display:flex;flex-direction:column;justify-content:flex-start;width:100%;height:100%;padding:5px 5px 8px;border:0;border-radius:14px;background:var(--card);box-shadow:0 0 0 1px var(--line);text-align:center;transition:transform .12s,box-shadow .12s}
.play:hover{box-shadow:0 0 0 2px var(--tint)}.play:active{transform:scale(.96)}
.card.live .play{box-shadow:0 0 0 3px var(--main)}
.thumb{position:relative;display:flex;align-items:center;justify-content:center;height:66px;flex:none;border-radius:10px;background:var(--bg);font-size:32px;overflow:hidden}
.thumb img{width:100%;height:100%;object-fit:cover}
.tag{position:absolute;right:4px;bottom:4px;padding:1px 7px;border-radius:9px;background:rgba(20,22,40,.72);color:#fff;font-size:11px;line-height:1.5}
.tag.go{background:var(--main)}
.name{display:block;margin-top:5px;font-size:13px;font-weight:600;line-height:1.3}
.how{display:block;margin-top:2px;font-size:11px;line-height:1.35;color:var(--muted)}
.card .star{position:absolute;z-index:1;top:6px;right:6px;width:24px;height:24px;line-height:24px;border-radius:50%;background:rgba(255,255,255,.88)}
.top{padding:0 14px 8px}
.card.off .thumb,.card.off .name{opacity:.5}
.chk{position:absolute;z-index:1;top:-7px;left:-6px;width:28px;height:28px;border-radius:50%;border:3px solid #fff;padding:0;background:var(--main);color:#fff;font-size:13px;font-weight:700;line-height:1}
.chk.off{background:#C9C7BE}
.empty{grid-column:1/-1;text-align:center;color:var(--muted);font-size:13px;padding:24px 10px}
.note{margin:0 14px;padding:7px 10px;border-radius:10px;background:#FFF4D6;font-size:12px}
.note[hidden]{display:none}
.foot{display:flex;align-items:center;gap:8px;padding:9px 14px 11px;border-top:1px solid var(--line);font-size:13px}
.foot label{display:flex;align-items:center;gap:6px;flex:1;min-width:0;white-space:nowrap}.foot input{flex:1;min-width:0;accent-color:var(--main)}
.foot .mini{border:1px solid var(--line);background:#fff;border-radius:9px;padding:4px 8px;font-size:12px;white-space:nowrap;flex:none}
.foot .mini:hover{background:#EEF4FF}
/* 滑到圓鈕上就出現的最愛列 */
.strip{position:fixed;width:340px;max-width:calc(100vw - 100px);padding:7px;border-radius:16px;background:#fff;box-shadow:0 6px 24px rgba(0,0,0,.35)}
.strip[hidden],.toast[hidden]{display:none}
.toast{position:fixed;max-width:260px;padding:8px 12px;border-radius:12px;background:#23263A;color:#fff;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.35)}
.fab.hit{animation:hit .45s ease-out}
@keyframes hit{0%{box-shadow:0 0 0 0 rgba(47,123,255,.8)}100%{box-shadow:0 0 0 16px rgba(47,123,255,0)}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;
const NS = 'http://www.w3.org/2000/svg';
const circle = (cx, cy, r, fill) => { const c = document.createElementNS(NS, 'circle'); for (const [k, v] of Object.entries({ cx, cy, r, fill })) c.setAttribute(k, v); return c; };
function lens() { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.append(circle(50, 50, 31, '#23263A'), circle(50, 50, 17, '#5B6DFF'), circle(39, 39, 8, '#fff'), circle(61, 62, 3.5, '#fff')); return s; }

export function mountDock(app) {
  const e = app.engine;
  let host = null, rootEl, fab, dock, grid, body, note, sw, titleS, titleN, dots, master, vol, board, quick, topBar, strip, stripBar, toast, toastT = 0, hideT = 0, offKeys = null, timer = null, open = false, cat = 0, pos = null, noteUntil = 0;
  const S = () => e.settings;
  const post = (patch) => window.postMessage({ type: msg('rc-save-settings'), patch }, location.origin);
  const apply = () => e.applySettings(S()).catch(() => {});

  function build() {
    host = document.createElement('div');
    host.id = 'reaction-cam-dock';
    host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;';
    const sh = host.attachShadow({ mode: 'open' });
    fab = h('button', { class: 'fab', type: 'button', title: 'Reaction Cam 控制台（可以拖著移動）', 'aria-label': 'Reaction Cam 控制台', 'aria-expanded': 'false' }, lens());
    titleS = h('small'); titleN = h('span');
    dots = CATS.map((c, i) => h('button', { type: 'button', title: c.sub + c.name, 'aria-label': c.sub + c.name, onclick: () => go(i) }, h('i')));
    sw = h('button', { class: 'sw catsw', type: 'button', role: 'switch', onclick: flipCat }, h('i'), h('span'));
    grid = h('div', { class: 'grid' });
    quick = makeQuick({ engine: () => e, ready, say, store: { get: S, set: (patch) => { Object.assign(S(), patch); post(patch); refresh(); } } });
    topBar = quick.bar(); stripBar = quick.bar(false);
    strip = h('div', { class: 'strip', hidden: true }, stripBar.el);
    toast = h('div', { class: 'toast', role: 'status', hidden: true });
    board = boardUI(() => e.board, quick);
    note = h('div', { class: 'note', role: 'status', hidden: true });
    body = h('div', { class: 'body' }, grid, board.el);
    master = h('button', { class: 'sw', type: 'button', role: 'switch', title: '全部特效的總開關', onclick: () => { S().enabled = S().enabled === false; apply(); post({ enabled: S().enabled }); render(); } }, h('i'), '啟用');
    vol = h('input', { type: 'range', min: '0', max: '1.5', step: '0.05', 'aria-label': '音效音量' });
    vol.oninput = () => { app.mixer.sfxVolume = S().sfxVolume = Number(vol.value); };
    vol.onchange = () => post({ sfxVolume: Number(vol.value) });
    const plate = h('button', { class: 'mini', type: 'button', title: '隱形、瞬間移動用：先拍下沒有人的背景', onclick: () => {
      e.scene.captureIn(3000);
      say('請在 3 秒內離開鏡頭，拍好之後再回來', 3400);
      setTimeout(() => say('背景拍好了', 2500), 3500);
    } }, '拍背景');
    const adv = h('button', { class: 'mini', type: 'button', title: '顯示／隱藏分數與偵測狀態（Alt+Shift+R）', onclick: () => app.panel?.toggle(true) }, '進階面板');
    dock = h('div', { class: 'dock', role: 'dialog', 'aria-label': 'Reaction Cam 控制台', hidden: true },
      h('div', { class: 'cats' }, h('button', { class: 'arrow', type: 'button', 'aria-label': '上一個類別', onclick: () => go(cat - 1) }, '‹'), h('div', { class: 'title' }, titleS, titleN), h('button', { class: 'arrow', type: 'button', 'aria-label': '下一個類別', onclick: () => go(cat + 1) }, '›')),
      h('div', { class: 'dots' }, dots), h('div', { class: 'top' }, topBar.el), sw, note, body,
      h('div', { class: 'foot' }, master, h('label', {}, '音量', vol), plate, adv));
    rootEl = h('div', { class: 'root' }, dock, strip, toast, fab);
    // 滑鼠移到圓鈕（或用鍵盤停在上面）→ 最愛列出來；離開半秒後收起來
    const show = () => { clearTimeout(hideT); if (open || fab.dataset.dragging || !quick.favs().length) return; stripBar.update(); strip.hidden = false; place(); };
    const hide = () => { clearTimeout(hideT); hideT = setTimeout(() => { strip.hidden = true; }, 500); };
    for (const el of [fab, strip]) { el.addEventListener('pointerenter', show); el.addEventListener('pointerleave', hide); el.addEventListener('focusin', (ev) => { if (ev.target.matches(':focus-visible')) show(); }); el.addEventListener('focusout', hide); }
    offKeys = quick.hotkeys(() => !!host, (ok) => { if (ok) { fab.classList.remove('hit'); void fab.offsetWidth; fab.classList.add('hit'); } tick(); });
    // 在控制台裡打字、按方向鍵不要觸發 Meet 的快捷鍵
    for (const t of ['keydown', 'keyup', 'keypress']) rootEl.addEventListener(t, (ev) => { if (t === 'keydown' && ev.key === 'Escape' && open) { setOpen(false); fab.focus(); } if (!ev.altKey && !ev.metaKey && !ev.ctrlKey) ev.stopPropagation(); });
    sh.append(css(DOCK_CSS + QUICK_CSS + BOARD_CSS), rootEl);
    drag();
    document.documentElement.appendChild(host);
    window.addEventListener('resize', place);
    place(); render();
    timer = setInterval(tick, 250);
  }

  // ---- 位置：圓鈕可以拖，面板開在它旁邊、不超出畫面 ----
  function place() {
    const W = innerWidth, H = innerHeight, p = pos || { x: 0, y: 0.5 };
    const x = 14 + p.x * Math.max(0, W - 80), y = 14 + p.y * Math.max(0, H - 80);
    fab.style.left = x + 'px'; fab.style.top = y + 'px';
    const right = x + 26 < W / 2, beside = (el) => { const w = el.offsetWidth, hh = el.offsetHeight; el.style.left = (right ? x + 60 : Math.max(12, x - w - 8)) + 'px'; el.style.top = Math.max(12, Math.min(H - hh - 12, y + 26 - hh / 2)) + 'px'; };
    if (!strip.hidden) beside(strip);
    if (!toast.hidden) beside(toast);
    if (!open) return;
    const w = dock.offsetWidth, hh = dock.offsetHeight;
    dock.style.left = Math.max(12, Math.min(W - w - 12, x + 26 < W / 2 ? x + 62 : x - w - 10)) + 'px';
    dock.style.top = Math.max(12, Math.min(H - hh - 12, y + 26 - hh / 2)) + 'px';
  }
  function drag() {
    let d = null;
    fab.onpointerdown = (ev) => { if (ev.button) return; d = { x: ev.clientX, y: ev.clientY, l: fab.offsetLeft, t: fab.offsetTop, moved: false }; fab.setPointerCapture(ev.pointerId); };
    fab.onpointermove = (ev) => {
      if (!d) return;
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 6) return;
      d.moved = true; fab.dataset.dragging = '1'; strip.hidden = true;
      const c = (v) => Math.max(0, Math.min(1, v));
      pos = { x: c((d.l + dx - 14) / Math.max(1, innerWidth - 80)), y: c((d.t + dy - 14) / Math.max(1, innerHeight - 80)) };
      place();
    };
    fab.onpointerup = () => { delete fab.dataset.dragging; if (d?.moved) { post({ dockPos: pos }); fab.dataset.dragged = '1'; } d = null; };
    fab.onpointercancel = () => { d = null; };
    fab.onclick = () => { if (fab.dataset.dragged) { delete fab.dataset.dragged; return; } setOpen(!open); };
  }
  function setOpen(v) {
    open = v; dock.hidden = !v; strip.hidden = toast.hidden = true; fab.setAttribute('aria-expanded', String(v));
    if (v) { render(); place(); tick(); }
  }

  // ---- 內容 ----
  function go(i) { cat = (i + CATS.length) % CATS.length; body.scrollTop = 0; render(); place(); }
  const list = () => { const c = CATS[cat]; return e.states.map((s) => s.r).filter((r) => (c.id === 'custom' ? r.custom : c.ids.includes(r.id))).sort((a, b) => c.ids.indexOf(a.id) - c.ids.indexOf(b.id)); };
  const isOn = (id) => S().reactions[id]?.enabled !== false;

  // 最愛、組合鍵改了：只更新星星和最愛列，卡片不用重畫
  function refresh() { topBar.update(); stripBar.update(); board.update(); for (const b of grid.querySelectorAll('.star')) quick.syncStar(b); }

  function render() {
    if (!host || !S()) return;
    const c = CATS[cat], off = catIsOff(S(), c), isBoard = c.id === 'board';
    rootEl.className = 'root cat-' + c.id;
    titleS.textContent = c.sub; titleN.textContent = c.name;
    dots.forEach((b, i) => b.classList.toggle('on', i === cat));
    sw.setAttribute('aria-checked', String(!off));
    sw.lastChild.textContent = off ? '這一類已關閉' : '這一類開啟中';
    master.setAttribute('aria-checked', String(S().enabled !== false));
    fab.classList.toggle('off', S().enabled === false);
    if (rootEl.getRootNode().activeElement !== vol) vol.value = S().sfxVolume ?? 1;
    grid.style.display = isBoard ? 'none' : ''; board.el.style.display = isBoard ? '' : 'none';
    grid.classList.toggle('cat-off', off);
    topBar.update();
    if (isBoard) { grid.replaceChildren(); board.update(); return; }
    const cards = list().map(card);
    grid.replaceChildren(...(cards.length ? cards : [h('div', { class: 'empty' }, '還沒有自訂特效。點擴充圖示 → 開啟試鏡頁，就能挑手勢、放自己的圖片和音效。')]));
  }

  function card(r) {
    const n = splitName(r), on = isOn(r.id), can = playable(r), cust = r.custom && (S().custom || []).find((x) => x.id === r.id);
    const icon = ICON[r.id] || presetOf(cust?.tpl)?.icon || '✨';
    const img = S().reactions[r.id]?.image;
    const pic = img ? h('img', { src: img, alt: '' }) : icon;
    if (img) pic.onerror = () => pic.replaceWith(icon);
    const how = cust ? (presetOf(cust.tpl) ? `比${presetOf(cust.tpl).label}` : '你錄的動作') : n.action;
    const label = cust ? r.name : shortName(n.result);
    const chk = h('button', { class: 'chk' + (on ? '' : ' off'), type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': `${label}：手勢觸發`, title: on ? '手勢觸發：開（點一下關掉）' : '手勢觸發：關（點一下打開）' }, '✓');
    chk.onclick = () => {
      if (catIsOff(S(), CATS[cat])) return say('這一類整個關著，先打開上面的類別開關');
      S().reactions[r.id] = { ...S().reactions[r.id], enabled: !isOn(r.id) };
      apply(); post({ reactions: { [r.id]: { enabled: isOn(r.id) } } }); refocus(r.id, '.chk');
    };
    const play = h('button', { class: 'play', type: 'button', title: can ? `播放${label}` : `要用手比：${how}` },
      h('div', { class: 'thumb' }, pic, h('span', { class: 'tag' + (can ? ' go' : '') }, can ? '▶ 播放' : '用手比')),
      h('span', { class: 'name' }, label), h('span', { class: 'how' }, how));
    play.onclick = () => {
      if (!can) return say(`「${label}」要跟著你的手，請比出：${how}${isOn(r.id) ? '' : '（目前關著，先勾起來）'}`, 5000);
      if (!ready('shot')) return;
      if (!e.fire(r.id)) say('正在播放中，等它結束再按');
      tick();
    };
    return h('div', { class: 'card' + (on ? '' : ' off'), dataset: { id: r.id } }, chk, play, can ? quick.star('r:' + r.id) : null);
  }
  // 重畫後把鍵盤焦點放回同一顆
  function refocus(id, sel) { render(); grid.querySelector(`.card[data-id="${id}"] ${sel}`)?.focus({ preventScroll: true }); }

  // 能不能放：總開關、攝影機
  function ready(kind) {
    if (kind !== 'sound') {
      if (S()?.enabled === false) { say('目前整個停用，先打開控制台左下角的「啟用」'); return false; }
      if (!e.pipelines.length) { say('還沒開攝影機，先在 Meet 打開鏡頭'); return false; }
    }
    return true;
  }
  function say(t, ms = 3500) {
    if (!open) { // 面板沒開：在圓鈕旁邊跳一句
      strip.hidden = true; toast.textContent = t; toast.hidden = false; place(); clearTimeout(toastT); toastT = setTimeout(() => { toast.hidden = true; }, ms); return;
    }
    note.textContent = t; note.hidden = false; noteUntil = performance.now() + ms;
  }

  function tick() {
    if (!strip.hidden) stripBar.update();
    if (!open) return;
    topBar.update();
    const outs = [...app.mixer.outputs], muted = outs.length > 0 && outs.every((o) => !o.out.enabled);
    if (performance.now() > noteUntil) {
      const t = e.vanishPhase() === 'gone' ? '你現在是隱形的，再按一次同一張卡片就回來' : muted ? '你在 Meet 靜音中，別人聽不到音效' : '';
      note.hidden = !t; if (note.textContent !== t) note.textContent = t;
    }
    if (CATS[cat].id === 'board') return board.update();
    for (const el of grid.children) if (el.dataset.id) el.classList.toggle('live', e.active.some((a) => a.st.r.id === el.dataset.id));
  }

  function flipCat() {
    const c = CATS[cat], s = S();
    toggleCat(s, c); apply();
    const ids = c.id === 'custom' ? (s.custom || []).map((x) => x.id) : c.ids;
    post({ catStash: s.catStash, reactions: Object.fromEntries(ids.map((id) => [id, { enabled: isOn(id) }])) });
    render();
  }

  let last = '';
  return {
    sync(s) {
      if (document.body?.dataset.rcNoDebug !== undefined) return; // 試鏡頁自己就有完整介面
      if (!pos && s.dockPos) pos = s.dockPos;
      if (s.showDock === false) { if (host) { clearInterval(timer); offKeys?.(); host.remove(); window.removeEventListener('resize', place); host = null; open = false; } return; }
      if (!host) {
        const start = () => { if (!host && S()?.showDock !== false) build(); };
        if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
        return;
      }
      // 有變才重畫：不然自己剛按的東西會因為存檔回來又重建一次、焦點跑掉
      const sig = JSON.stringify([s.enabled, s.sfxVolume, s.catStash, s.favs, s.combos, (s.custom || []).map((c) => [c.id, c.name]), Object.entries(s.reactions).map(([k, v]) => [k, v.enabled, v.image?.length])]);
      if (sig !== last) { last = sig; const top = body.scrollTop, a = rootEl.getRootNode().activeElement, id = a?.closest?.('.card')?.dataset.id, sel = a?.classList.contains('chk') ? '.chk' : '.play'; render(); body.scrollTop = top; if (id) grid.querySelector(`.card[data-id="${id}"] ${sel}`)?.focus({ preventScroll: true }); }
    },
  };
}
