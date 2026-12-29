// 效果器的按鈕畫面。Meet 控制台（dock.js）和試鏡頁共用。不用 innerHTML（Meet 會擋）。
import { SOUNDS, SHOTS, FILTERS } from '../board/index.js';
import { h } from '../lib/dom.js';

export const BOARD_CSS = `
.board{display:block;text-align:left}
.board h5{margin:0 0 8px;font-size:13px;font-weight:600;color:var(--ink);display:flex;align-items:baseline;gap:8px}
.board h5 small{font-weight:400;font-size:12px;color:var(--muted)}
.board section{margin-bottom:16px}
.board .keys{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px}
.board .key{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0;padding:9px 4px 8px;border:2px solid transparent;border-radius:14px;background:var(--card);box-shadow:0 0 0 1px var(--line);color:var(--ink);font:inherit;font-size:13px;line-height:1.35;cursor:pointer;transition:transform .1s,background .15s,border-color .15s}
.board .key b{font-size:26px;line-height:1.25;font-weight:400}
.board .key:hover{background:var(--bg)}
.board .key:active{transform:scale(.94)}
.board .key.on{border-color:var(--main);background:var(--bg)}
.board .key:focus-visible{outline:3px solid rgba(47,123,255,.4);outline-offset:1px}
.board .str{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13px;color:var(--ink)}
.board .str[hidden]{display:none}
.board .str input{flex:1;min-width:0;accent-color:var(--main)}
.board .str span:last-child{min-width:40px;text-align:right;font-variant-numeric:tabular-nums}
.board .stop{width:100%;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:8px;font:inherit;font-size:13px;cursor:pointer}
.board .stop:disabled{opacity:.45;cursor:default}
`;

// getBoard：回傳 Board（試鏡頁載入時引擎可能還沒好）。before()：按之前先檢查，回傳 false 就不放。
export function boardUI(getBoard, before = () => true) {
  const keys = [];
  const key = (kind, x, run) => {
    const b = h('button', { class: 'key', type: 'button', 'aria-pressed': 'false' }, h('b', {}, x.icon), x.name);
    b.onclick = () => { const bd = getBoard(); if (bd && before(kind)) { run(bd); update(); } };
    keys.push({ kind, x, b });
    return b;
  };
  const range = h('input', { type: 'range', min: '0.1', max: '1', step: '0.05', 'aria-label': '濾鏡強度' });
  const val = h('span');
  range.oninput = () => { const bd = getBoard(); if (bd) bd.strength = Number(range.value); update(); };
  const str = h('label', { class: 'str' }, h('span', {}, '強度'), range, val);
  const stop = h('button', { class: 'stop', type: 'button' }, '全部停止');
  stop.onclick = () => { getBoard()?.stopAll(); update(); };
  const sec = (title, hint, kind, list, run, ...more) => h('section', {}, h('h5', {}, title, h('small', {}, hint)), h('div', { class: 'keys' }, list.map((x) => key(kind, x, (bd) => run(bd, x.id)))), ...more);
  const el = h('div', { class: 'board' },
    sec('音效', '播放中再按一次停止', 'sound', SOUNDS, (bd, id) => { bd.sound(id).then(update); }),
    sec('特效', '按一下放一次，可以疊在一起', 'shot', SHOTS, (bd, id) => bd.shot(id)),
    sec('濾鏡', '一直開著，再按一次關掉', 'filter', FILTERS, (bd, id) => bd.setFilter(id), str),
    stop);

  function update() {
    const bd = getBoard();
    for (const { kind, x, b } of keys) {
      const on = !!bd && (kind === 'sound' ? bd.playing.has(x.id) : kind === 'shot' ? bd.shots.some((s) => s.def.id === x.id) : bd.filter?.def.id === x.id);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      if (kind === 'sound') b.hidden = !!x.needsFile && !bd?.hasSound(x), b.style.display = b.hidden ? 'none' : '';
    }
    str.hidden = !bd?.filter;
    if (bd) { range.value = bd.strength; val.textContent = Math.round(bd.strength * 100) + '%'; }
    stop.disabled = !bd || !(bd.playing.size || bd.shots.length || bd.filter);
  }
  update();
  return { el, update };
}
