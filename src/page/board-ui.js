// 效果器的按鈕畫面。Meet 控制台（dock.js）和試鏡頁共用。不用 innerHTML（Meet 會擋）。
import { SOUNDS, SHOTS, FILTERS, COMBOS } from '../board/index.js';
import { h } from '../lib/dom.js';

export const BOARD_CSS = `
.board{display:block;text-align:left}
.board h5{margin:0 0 8px;font-size:13px;font-weight:600;color:var(--ink);display:flex;align-items:baseline;gap:8px}
.board h5 small{font-weight:400;font-size:12px;color:var(--muted)}
.board section{margin-bottom:16px}
.board .keys{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px}
.board .cell{position:relative;min-width:0}
.board .cell .star{position:absolute;top:1px;right:1px}
.board .cell .del{position:absolute;top:1px;left:1px;width:26px;height:26px;border:0;padding:0;background:none;color:#9a9eb0;font-size:12px;cursor:pointer}
.board .cell .del:hover{color:#A32D2D}
.board .key{display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;height:100%;padding:9px 4px 8px;border:2px solid transparent;border-radius:14px;background:var(--card);box-shadow:0 0 0 1px var(--line);color:var(--ink);font:inherit;font-size:13px;line-height:1.35;cursor:pointer;transition:transform .1s,background .15s,border-color .15s}
.board .key b{font-size:26px;line-height:1.25;font-weight:400;white-space:nowrap}
.board .key b.two{font-size:20px;line-height:1.625}
.board .key span{max-width:100%;overflow-wrap:anywhere}
.board .key:hover{background:var(--bg)}
.board .key:active{transform:scale(.94)}
.board .key.on{border-color:var(--main);background:var(--bg)}
.board .key.add{box-shadow:none;border:2px dashed var(--tint);background:transparent}
.board .key:focus-visible{outline:3px solid rgba(47,123,255,.4);outline-offset:1px}
.board.making .cell .star,.board.making .sec-combo{display:none}
.board .maker{position:sticky;top:0;z-index:2;margin-bottom:16px;box-shadow:0 4px 14px rgba(35,38,58,.16);border-radius:14px;background:var(--bg);padding:11px 12px;font-size:13px;color:var(--ink)}
.board .maker[hidden]{display:none}
.board .maker input{display:block;width:100%;margin:8px 0;border:1px solid var(--line);border-radius:9px;background:#fff;color:var(--ink);padding:7px 10px;font:inherit}
.board .maker .rowb{display:flex;gap:8px}
.board .maker .rowb button{border:1px solid var(--line);border-radius:9px;background:#fff;color:var(--ink);padding:6px 14px;font:inherit;cursor:pointer}
.board .maker .rowb button.ok{background:var(--main);border-color:var(--main);color:#fff}
.board .maker .rowb button:disabled{opacity:.45;cursor:default}
.board .str{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13px;color:var(--ink)}
.board .str[hidden]{display:none}
.board .str input{flex:1;min-width:0;accent-color:var(--main)}
.board .str span:last-child{min-width:40px;text-align:right;font-variant-numeric:tabular-nums}
.board .stop{width:100%;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:8px;font:inherit;font-size:13px;cursor:pointer}
.board .stop:disabled{opacity:.45;cursor:default}
`;
const MAX_COMBOS = 12;

// getBoard：回傳 Board（試鏡頁載入時引擎可能還沒好）。quick：makeQuick() 的結果（播放、最愛、存檔都走它）。
export function boardUI(getBoard, quick) {
  const cells = [];
  let making = null; // 正在組：{ s, x, f }（各自選到的 id）
  const cell = (ref, icon, name, two) => {
    const b = h('button', { class: 'key', type: 'button', 'aria-pressed': 'false' }, h('b', { class: two ? 'two' : null }, icon), h('span', {}, name));
    const st = quick.star(ref), el = h('div', { class: 'cell' }, b, st);
    b.onclick = () => {
      if (making && ref[0] !== 'c') { const k = ref[0], id = ref.slice(2); making[k] = making[k] === id ? null : id; } else quick.run(ref);
      update();
    };
    const c = { ref, b, st, el };
    cells.push(c);
    return c;
  };
  const range = h('input', { type: 'range', min: '0.1', max: '1', step: '0.05', 'aria-label': '濾鏡強度' });
  const val = h('span');
  range.oninput = () => { const bd = getBoard(); if (bd) bd.strength = Number(range.value); update(); };
  const str = h('label', { class: 'str' }, h('span', {}, '強度'), range, val);
  const stop = h('button', { class: 'stop', type: 'button' }, '全部停止');
  stop.onclick = () => { getBoard()?.stopAll(); update(); };

  // ---- 組合鍵：內建幾個＋自己組（挑音效＋特效＋濾鏡，按一下一起放）----
  const comboKeys = h('div', { class: 'keys' });
  const picked = h('div'), nameIn = h('input', { type: 'text', maxlength: '8', placeholder: '取個名字（最多 8 個字）', 'aria-label': '組合鍵名稱' });
  const ok = h('button', { class: 'ok', type: 'button' }, '儲存');
  const maker = h('div', { class: 'maker', hidden: true }, picked, nameIn, h('div', { class: 'rowb' }, ok, h('button', { type: 'button', onclick: () => tryIt() }, '試放'), h('button', { type: 'button', onclick: () => setMaking(null) }, '取消')));
  const parts = () => ['s', 'x', 'f'].filter((k) => making?.[k]).map((k) => ({ ref: `${k}:${making[k]}` }));
  const tryIt = () => { if (parts().length) { quick.tryCombo({ id: '_try', parts: parts() }); update(); } };
  ok.onclick = () => {
    const ps = parts(), s = quick.store.get();
    if (ps.length < 2) return;
    const infos = ps.map((p) => quick.info(p.ref));
    const c = { id: 'my-' + Date.now().toString(36), icon: infos.slice(0, 2).map((i) => i.icon).join(''), name: nameIn.value.trim() || infos.slice(0, 2).map((i) => i.name).join('＋').slice(0, 8), parts: ps };
    setMaking(null);
    quick.store.set({ combos: [...(s.combos || []), c] });
    update();
  };
  function setMaking(v) { making = v; nameIn.value = ''; maker.hidden = !v; el.classList.toggle('making', !!v); update(); if (v) el.scrollIntoView?.({ block: 'nearest' }); }
  let comboSig = null;
  function renderCombos() {
    const mine = quick.store.get()?.combos || [], sig = JSON.stringify(mine);
    if (sig === comboSig) return;
    comboSig = sig;
    for (let i = cells.length - 1; i >= 0; i--) if (cells[i].ref[0] === 'c') cells.splice(i, 1);
    const add = h('button', { class: 'key add', type: 'button', onclick: () => setMaking({}) }, h('b', {}, '＋'), h('span', {}, '自己組'));
    comboKeys.replaceChildren(...COMBOS.map((c) => cell('c:' + c.id, c.icon, c.name).el), ...mine.map((c) => {
      const x = cell('c:' + c.id, c.icon, c.name, true);
      x.el.append(h('button', { class: 'del', type: 'button', title: '刪掉這個組合鍵', 'aria-label': `刪掉${c.name}`, onclick: () => {
        const s = quick.store.get();
        quick.store.set({ combos: (s.combos || []).filter((y) => y.id !== c.id), favs: (s.favs || []).filter((r) => r !== 'c:' + c.id) });
        update();
      } }, '✕'));
      return x.el;
    }), mine.length < MAX_COMBOS ? h('div', { class: 'cell' }, add) : '');
  }

  const sec = (cls, title, hint, keys, ...more) => h('section', { class: cls }, h('h5', {}, title, h('small', {}, hint)), keys, ...more);
  const grid = (k, list) => h('div', { class: 'keys' }, list.map((x) => cell(`${k}:${x.id}`, x.icon, x.name).el));
  const el = h('div', { class: 'board' }, maker,
    sec('sec-combo', '組合鍵', '一顆按鈕同時放音效和特效', comboKeys),
    sec('', '音效', '播放中再按一次停止', grid('s', SOUNDS)),
    sec('', '特效', '按一下放一次，可以疊在一起', grid('x', SHOTS)),
    sec('', '濾鏡', '一直開著，再按一次關掉', grid('f', FILTERS), str),
    stop);

  function update() {
    renderCombos();
    const bd = getBoard();
    for (const { ref, b, st, el: box } of cells) {
      const on = making && ref[0] !== 'c' ? making[ref[0]] === ref.slice(2) : quick.isOn(ref);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      quick.syncStar(st);
      if (ref[0] === 's') { const s = SOUNDS.find((x) => x.id === ref.slice(2)); if (s.needsFile) box.style.display = bd?.hasSound(s) ? '' : 'none'; }
    }
    if (making) {
      const names = parts().map((p) => quick.info(p.ref)).map((i) => `${i.icon} ${i.name}`);
      picked.textContent = names.length ? '已選：' + names.join(' ＋ ') : '在下面各挑一個音效、特效或濾鏡（至少兩個），選好按儲存。';
      ok.disabled = names.length < 2;
    }
    str.hidden = !bd?.filter;
    if (bd) { range.value = bd.strength; val.textContent = Math.round(bd.strength * 100) + '%'; }
    stop.disabled = !bd?.busy();
  }
  update();
  return { el, update };
}
