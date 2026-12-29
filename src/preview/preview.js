import { mountArmor } from "./armor.js";
import { motionLab } from './motion-lab.js';
// 試鏡頁（0.12.0 新版）：在擴充自己的頁面裡跑跟 Meet 一模一樣的流程（同一份 bridge + page 程式碼），
// 加上新的設定介面：上面畫面、下面類別卡片（動作迷因／動作特效／人物特效／自訂）。
// 點卡片 → 左邊設定、畫面滑到右邊，即時顯示這個動作的分數。自訂類別可以錄自己的動作。
import '../bridge/bridge.js';
import '../page/main.js';
import { mountSkeleton } from './skeleton.js';
import { mountRecorder } from './recorder.js';
import reactions from '../reactions/index.js';
import { STORAGE_KEY, mergeSettings, stamp, isMine } from '../lib/settings.js';
import { importImage } from '../lib/animated-image.js';
import { withBundled } from '../lib/bundled.js';
import { h, css } from '../lib/dom.js';
import { CATS, ICON, splitName, catIds, catIsOff, toggleCat } from '../lib/categories.js';
import { boardUI, BOARD_CSS } from '../page/board-ui.js';
import { makeQuick, QUICK_CSS } from '../page/quick.js';
import { EXT_ID, VERSION } from '../lib/ext-id.js';
import { CUSTOM_MODES, makeCustomReaction, newCustomId } from '../lib/custom.js';
import { extract, buildTemplate, match } from '../lib/pose-features.js';
import { PRESETS, presetOf, presetTpl } from '../lib/preset-gestures.js';
import { makePack, readPack, addItems, mergeBackup } from '../lib/pack.js';
import * as folder from '../lib/save-folder.js';
import { viewEditor } from '../lib/view-editor.js';
import { builtinSounds } from '../effects/sounds.js';
import { dataUrlToBlob } from '../lib/data-url.js';

const $ = (id) => document.getElementById(id);
const app = () => window.__reactionCamApps?.[EXT_ID];
const engine = () => app()?.engine;

// ---------- 類別 ----------
// 分類、圖示在 lib/categories.js（跟 Meet 控制台共用）
let S = null;          // 目前設定（chrome.storage）
let shown = null;      // 補上素材資料夾之後（顯示縮圖用）
let catIdx = 0, dir = 1;
let openId = null;     // 打開設定的反應 id（'new' = 新增自訂）

const armorCard = {
  id:'armor', name:'鋼鐵人 → 拍手兩下著裝，再拍兩下卸裝', teach:false, effect:{type:'armor'},
  settings:['body','head'].map((key,i)=>({
    key, type:'range', label:i?'頭盔大小':'全身裝甲大小', min:80, max:i?140:155,
    step:1, default:i?110:116, fmt:v=>v+'%'
  }))
};
const allReactions = () => [armorCard, ...reactions, ...(S?.custom || []).map(makeCustomReaction)];
const R = (id) => allReactions().find((r) => r.id === id);
const C = (id) => S.reactions[id] || (S.reactions[id] = { enabled: true });

// ---------- 存檔 ----------
let saveQ = Promise.resolve(); // 一次存一筆：連點時不會互相蓋掉
function save(mut) { return (saveQ = saveQ.catch(() => {}).then(() => saveNow(mut))); }
async function saveNow(mut) {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  const s = mergeSettings(res[STORAGE_KEY]);
  mut(s);
  await chrome.storage.local.set({ [STORAGE_KEY]: stamp(s) });
  S = s;
  if (hasStuff(s)) navigator.storage?.persist?.().catch(() => {}); // 請瀏覽器不要自動清掉（網站版）
  await refreshShown();
  flashSaved('已儲存');
  folder.scheduleWrite(s).then((st) => { if (st === 'ok') flashSaved('已儲存，也寫進存檔資料夾'); else if (st === 'ask' || st === 'error') renderSaveBar(); });
}
let savedT = null;
function flashSaved(t) { const e = $('saved'); e.textContent = '✓ ' + t; e.classList.add('show'); clearTimeout(savedT); savedT = setTimeout(() => e.classList.remove('show'), 1800); }
async function refreshShown() { armor.sync(); shown = await withBundled(S); }
const imgOf = (id) => shown?.reactions?.[id]?.image || S.reactions[id]?.image || null;

// ---------- 畫面轉場 ----------
const vt = (fn) => (document.startViewTransition ? document.startViewTransition(fn) : fn());

// ---------- 類別＋卡片 ----------
let holdTimer = 0;
function renderCats() {
  const c = CATS[catIdx];
  // 切換時先撐住格子高度，卡片少的類別才不會讓頁面突然變短、畫面跳一下（0.12.3）
  const g = $('grid');
  if (g.offsetHeight) { g.style.minHeight = g.offsetHeight + 'px'; clearTimeout(holdTimer); holdTimer = setTimeout(() => { g.style.minHeight = ''; }, 900); }
  document.body.className = 'cat-' + c.id;
  renderTabs();
  renderGrid();
  updateCatSwitch();
}

// 資料夾標籤：按鈕只建一次，之後只換選取狀態（鍵盤焦點才不會不見）
function renderTabs() {
  const box = $('tabs');
  if (!box.children.length) box.replaceChildren(...CATS.map((c, i) => h('button', { class: `tab t-${c.id}`, type: 'button', role: 'tab', 'aria-controls': 'folder', onclick: () => { goCat(i); if (sideClosed) setSide(false); } }, c.tab)));
  [...box.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === catIdx)); b.tabIndex = i === catIdx ? 0 : -1; });
}
// ---------- 收合左邊清單（0.27.1）：鏡頭放大，左邊只留直的標籤。只記在這個瀏覽器 ----------
let sideClosed = false;
try { sideClosed = localStorage.getItem('rc-side') === '1'; } catch { /* 沒有 localStorage 就每次都展開 */ }
function syncSide() {
  document.documentElement.classList.toggle('side-closed', sideClosed);
  const b = $('side');
  b.setAttribute('aria-expanded', String(!sideClosed));
  b.lastElementChild.textContent = sideClosed ? '打開清單' : '收起清單';
}
function setSide(v) {
  sideClosed = v;
  try { localStorage.setItem('rc-side', v ? '1' : '0'); } catch { /* 記不住也沒關係 */ }
  vt(syncSide);
}
$('side').onclick = () => setSide(!sideClosed);
syncSide();

function goCat(i) {
  const n = CATS.length, to = (i + n) % n;
  if (to === catIdx) return;
  dir = i > catIdx ? 1 : -1; catIdx = to;
  const focus = $('tabs').contains(document.activeElement);
  renderCats();
  $('folder').scrollTop = 0;
  if (focus) $('tabs').children[catIdx].focus();
}

// ---------- 類別總開關（0.18.3，邏輯在 lib/categories.js）----------
function updateCatSwitch() {
  const c = CATS[catIdx], off = catIsOff(S, c), b = $('catsw');
  b.setAttribute('aria-checked', String(!off));
  const ids = catIds(S, c).filter((id) => R(id)), on = ids.filter((id) => C(id).enabled !== false).length;
  b.firstElementChild.textContent = off ? `${c.tab}全部關閉中，打開會還原` : `${ids.length} 個，開著 ${on} 個`;
  b.hidden = !ids.length;
  $('grid').classList.toggle('cat-off', off);
}
$('catsw').onclick = async () => {
  const c = CATS[catIdx];
  await save((s) => toggleCat(s, c));
  renderGrid(); updateCatSwitch();
};

function thumb(id, r) {
  const img = imgOf(id);
  return h('div', { class: 'thumb' }, img ? h('img', { src: img, alt: '' }) : (ICON[id] || (r?.custom ? presetOf(S.custom.find((x) => x.id === id)?.tpl)?.icon || '🎬' : '✨')));
}

function check(id) {
  const on = C(id).enabled !== false;
  const b = h('button', { class: 'chk' + (on ? '' : ' off'), title: on ? '已開啟（點一下關掉）' : '已關閉（點一下開啟）', 'aria-label': '開關' }, '✓');
  b.onclick = (e) => { e.stopPropagation(); if (catIsOff(S, CATS[catIdx])) { flashSaved('這一類目前整個關閉，請先打開類別開關'); return; } const v = C(id).enabled === false; b.classList.toggle('off', !v); b.closest('.card')?.classList.toggle('off', !v); save((s) => { s.reactions[id] = { ...s.reactions[id], enabled: v }; }).then(updateCatSwitch); };
  return b;
}

// 效果器（0.25.0）：跟 Meet 控制台同一份按鈕
document.head.append(css(QUICK_CSS + BOARD_CSS));
const quick = makeQuick({
  engine, say: (t) => flashSaved(t),
  ready: (kind) => { if (kind === 'sound' || engine()?.pipelines.length) return true; flashSaved('先開鏡頭才看得到特效'); return false; },
  store: { get: () => S || {}, set: (patch) => { Object.assign(S, patch); favBar.update(); save((s) => Object.assign(s, patch)).then(() => { favBar.update(); board.update(); }); } },
});
const favBar = quick.bar();
const board = boardUI(() => engine()?.board, quick);
const boardBox = h('div', {}, h('div', { class: 'favbox' }, h('h5', {}, '我的最愛', h('small', {}, '在 Meet 滑到小圓鈕就出現，也可以按 Alt+1～6（Mac 是 ⌥1～6）')), favBar.el), board.el);
quick.hotkeys(() => !!S && !openId);

function renderGrid() {
  const c = CATS[catIdx];
  $('grid').classList.toggle('is-board', c.id === 'board');
  if (c.id === 'board') { favBar.update(); board.update(); $('grid').replaceChildren(boardBox); return; }
  const ids = c.id === 'custom' ? (S.custom || []).map((x) => x.id) : c.ids;
  const cards = [];
  if (c.id === 'custom') {
    cards.push(h('div', { class: 'card add', onclick: (e) => openDetail('new', e.currentTarget) }, h('div', { class: 'thumb' }, '＋'), h('div', { class: 'name' }, '新增特效'), h('div', { class: 'sub' }, '挑手勢 → 放圖片音效 → 完成')));
  }
  for (const id of ids) {
    const r = R(id); if (!r) continue;
    const n = splitName(r);
    const cust = (S.custom || []).find((x) => x.id === id);
    const card = h('div', { class: 'card' + (C(id).enabled === false ? ' off' : ''), dataset: { id } },
      check(id), thumb(id, r), h('div', { class: 'name' }, cust ? cust.name : n.action), h('div', { class: 'sub' }, cust ? CUSTOM_MODES.find((m) => m.id === (cust.mode || 'popup'))?.label : n.result));
    card.onclick = () => openDetail(id, card);
    cards.push(card);
  }
  if (c.id === 'custom') cards.push(h('div', { class: 'card add', onclick: pickPack }, h('div', { class: 'thumb' }, '📦'), h('div', { class: 'name' }, '匯入特效包'), h('div', { class: 'sub' }, '朋友給你的檔案，也可以直接拖進來')));
  cards.forEach((el, i) => {
    el.style.setProperty('--dir', dir); el.style.animationDelay = `${Math.min(i, 8) * 18}ms`;
    el.tabIndex = 0; // 鍵盤也能打開
    el.onkeydown = (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); } };
  });
  $('grid').replaceChildren(...cards);
}

window.addEventListener('keydown', (e) => {
  if (openId || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft') goCat(catIdx - 1);
  if (e.key === 'ArrowRight') goCat(catIdx + 1);
});

// ---------- 設定面板 ----------
function openDetail(id, fromCard) {
  const th = fromCard?.querySelector('.thumb');
  if (th) th.style.viewTransitionName = 'hero';
  vt(() => {
    if (th) th.style.viewTransitionName = '';
    openId = id;
    $('app').className = 'detail-mode';
    renderDetail();
    window.scrollTo({ top: 0 });
  });
}
function closeDetail() {
  stopRecording(true);
  const id = openId;
  vt(() => {
    openId = null;
    $('app').className = 'home';
    $('detail').replaceChildren(); $('hud').hidden = true;
    renderCats();
    const th = id && $('grid').querySelector(`.card[data-id="${id}"] .thumb`);
    if (th) { th.style.viewTransitionName = 'hero'; setTimeout(() => { th.style.viewTransitionName = ''; }, 600); }
  });
}
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeDetail(); });

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

// 自訂特效：圖片、音效一起丟進來，自動分好
async function assignFiles(id, files) {
  const patch = {};
  let tooBig = false;
  for (const file of files) {
    if (file.type.startsWith('image/')) { const d = await importImage(file); if (d) patch.image = d; else tooBig = true; }
    else if (file.type.startsWith('audio/')) { if (file.size > 5e6) { alert('音檔請小於 5MB'); tooBig = true; continue; } patch.sound = await toDataUrl(file); }
  }
  if (!Object.keys(patch).length) { if (!tooBig) alert('請放圖片（png / jpg / gif）或音檔（mp3 / wav）'); return; }
  await save((s) => { s.reactions[id] = { ...s.reactions[id], ...patch }; });
  if (openId === id) renderDetail();
}

function uploader(id, f) {
  const cur = S.reactions[id]?.[f.key];
  const fromFolder = !cur && shown?.reactions?.[id]?.[f.key];
  const val = cur || fromFolder;
  const inp = h('input', { type: 'file', accept: f.type + '/*', style: 'display:none' });
  const put = async (file) => {
    if (!file) return;
    if (!file.type.startsWith(f.type + '/')) { alert(f.type === 'image' ? '請選圖片檔' : '請選音檔（mp3 / wav）'); return; }
    if (f.type === 'audio' && file.size > 5e6) { alert('音檔請小於 5MB'); return; }
    const data = f.type === 'image' ? await importImage(file) : await toDataUrl(file);
    if (!data) return;
    await save((s) => { s.reactions[id] = { ...s.reactions[id], [f.key]: data }; });
    renderDetail();
  };
  inp.onchange = () => put(inp.files[0]);
  let mini;
  if (f.type === 'image') mini = h('div', { class: 'mini' }, val ? h('img', { src: val, alt: '' }) : '🖼️');
  else mini = h('div', { class: 'mini' }, '🔊');
  const txt = val ? (fromFolder ? '用素材資料夾裡的檔案' : '已上傳') : (f.type === 'image' ? '還沒有圖片，拖進來或按上傳' : '還沒有音效（會用內建音效）');
  const box = h('div', { class: 'upl' }, mini, h('div', { class: 'txt' }, txt),
    val && f.type === 'audio' ? h('button', { class: 'ghost', onclick: () => { const a = new Audio(val); a.play(); } }, '▶') : null,
    h('button', { class: 'ghost', onclick: () => inp.click() }, val ? '更換' : '上傳'),
    cur ? h('button', { class: 'ghost', title: '移除', onclick: async () => { await save((s) => { s.reactions[id] = { ...s.reactions[id], [f.key]: null }; }); renderDetail(); } }, '✕') : null, inp);
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('over'); if (R(id)?.custom) assignFiles(id, [...e.dataTransfer.files]); else put(e.dataTransfer.files[0]); });
  return h('div', { class: 'f' }, h('label', {}, f.label), box);
}

function rangeField(label, value, { min, max, step, fmt = (v) => Number(v).toFixed(2), onchange }) {
  const out = h('span', { class: 'val' }, fmt(value));
  const inp = h('input', { type: 'range', min, max, step });
  inp.value = value;
  inp.oninput = () => { out.textContent = fmt(inp.value); };
  inp.onchange = () => onchange(Number(inp.value));
  return h('div', { class: 'f' }, h('label', {}, label), h('div', { class: 'rowx' }, inp, out));
}

// 點左上角的圖（或設定裡的按鈕）→ 跳出視窗，編輯彈出圖片的大小、位置、蓋滿／完整顯示（0.12.15）
function openViewModal(r) {
  const f = (r.settings || []).find((x) => x.type === 'image');
  if (!f) return;
  const id = r.id, c = C(id);
  const imgSrc = c[f.key] || shown?.reactions?.[id]?.[f.key];
  if (!imgSrc) return;
  const vk = f.key + 'View';
  const close = () => bg.remove();
  const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(); } },
    h('div', { class: 'modal' },
      h('h3', {}, '彈出圖片的大小與位置'),
      viewEditor(r, { imgSrc, initial: c[vk], onCommit: (v) => save((s) => { s.reactions[id] = { ...s.reactions[id], [vk]: v }; }), playSound: () => playFx(r) }),
      h('div', { class: 'btnrow', style: 'justify-content:flex-end;margin-top:12px' }, h('button', { class: 'primary', onclick: close }, '完成'))));
  document.body.append(bg);
}

// 預覽彈出效果時播這個反應的音效（上傳的 > 素材資料夾 > 內建）
let fxCtx = null;
async function playFx(r) {
  try {
    fxCtx ||= new AudioContext();
    if (fxCtx.state !== 'running') await fxCtx.resume();
    const key = r.effect.sound;
    const url = key ? (S.reactions[r.id]?.[key] || shown?.reactions?.[r.id]?.[key]) : null;
    let buf = null;
    if (url) buf = await fxCtx.decodeAudioData(await dataUrlToBlob(url).arrayBuffer());
    else if (r.effect.fallbackSound && builtinSounds[r.effect.fallbackSound]) buf = builtinSounds[r.effect.fallbackSound](fxCtx);
    if (!buf) return;
    const n = fxCtx.createBufferSource(); n.buffer = buf; n.connect(fxCtx.destination); n.start();
  } catch (e) { console.warn('預覽音效播放失敗', e); }
}

function settingsFields(r) {
  const id = r.id, c = C(id), els = [];
  for (const f of r.settings || []) {
    if (f.type === 'image' || f.type === 'audio') {
      els.push(uploader(id, f));
      const imgSrc = f.type === 'image' && (c[f.key] || shown?.reactions?.[id]?.[f.key]);
      if (imgSrc) els.push(h('div', { class: 'f' }, h('button', { class: 'ghost', onclick: () => openViewModal(r) }, '✎ 編輯彈出圖片的大小與位置')));
    }
    else if (f.type === 'range') els.push(rangeField(f.label, c[f.key] ?? f.default, { ...f, onchange: (v) => save((s) => { s.reactions[id] = { ...s.reactions[id], [f.key]: v }; }) }));
    else if (f.type === 'toggle') {
      const cb = h('input', { type: 'checkbox' }); cb.checked = c[f.key] !== false;
      cb.onchange = () => save((s) => { s.reactions[id] = { ...s.reactions[id], [f.key]: cb.checked }; });
      els.push(h('div', { class: 'f' }, h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--ink)' }, cb, f.label)));
    }
  }
  return els;
}

function renderDetail() {
  const box = $('detail');
  if (openId === 'new') return renderNew(box);
  const r = R(openId);
  if (!r) return closeDetail();
  if (r.custom) return renderCustom(box, r);
  const n = splitName(r);
  const msg = h('div', { class: 'msg' });
  const acts = h('div', { class: 'acts' },
    h('button', { class: 'primary', onclick: () => { engine()?.fire(r.id); } }, r.effect.type === 'dust' || r.effect.type === 'auroraGate' || r.effect.type === 'teleport' || r.effect.type === 'shadowClone' ? '測試（消失／回來）' : '測試觸發'),
    r.teach === false ? null : h('button', { class: 'ghost', onclick: async () => {
      const e = engine(); if (!e) return;
      const res = await e.teach(r.id, (label, left) => { msg.textContent = left > 0 ? `${label}（${Math.ceil(left / 1000)}）` : label; });
      if (!res) msg.textContent = '沒看清楚你的臉，請正對鏡頭再試一次';
      else if (!res.ok) msg.textContent = `動作前後差不多（${res.relax.toFixed(2)} → ${res.act.toFixed(2)}），動作大一點再試一次`;
      else { await save((s) => { s.reactions[r.id] = { ...s.reactions[r.id], threshold: res.threshold }; }); msg.textContent = `學好了：門檻設為 ${res.threshold.toFixed(2)}`; renderDetail(); }
    } }, '教它認我的動作'));
  const suit=r.id==='armor';
  if(suit)acts.replaceChildren(armor.start,armor.visor,armor.launch);
  const panel = h('div', { class: 'panel' },
    h('button', { class: 'back', onclick: closeDetail }, '‹ 返回'),
    suit ? h('div',{class:'hero'},check(r.id),thumb(r.id,r)) :
    h('div', { class: 'hero editable', title: '點一下編輯彈出圖片的大小與位置', onclick: (e) => { if (!e.target.closest('.chk')) openViewModal(r); } }, check(r.id), thumb(r.id, r), h('span', { class: 'edit-tag' }, '✎ 編輯大小')),
    h('div', { class: 'ptitle' }, n.action),
    h('div', { class: 'psub' }, '→ ' + n.result),
    acts, suit ? armor.status : msg,
    suit ? h('div',{class:'psub'},'試鏡限定。起飛前建議先拍背景，讓雙腳入鏡。拍手兩下著裝，再拍兩下裝甲會自己飛走（要看得到雙手、也要拍出聲音；麥克風不能用時只看動作）。輕敲太陽穴開合面罩。叉腰展示，點頭亮眼，手掌張開朝鏡頭停一下會發射掌心炮，一直張著會連發，握拳或放下就停。雙手往兩側張開挺胸停一下會發射胸口砲。雙手打直往下、手腕微微張開停 0.7 秒＝起飛，飛走後再做一次同樣的動作才會飛回來（要能看到手肘和手腕）。') : null,
    h('div', { class: 'sec' }, h('h4', {}, '設定'), ...settingsFields(r)));
  box.replaceChildren(panel);
  if(suit)$('hud').hidden=true;
  else showHud(r.id);
}

// ---------- 自訂特效（0.23.0 改成三步：挑手勢 → 放圖片音效 → 選怎麼出現）----------
function presetGrid(tpl, onPick, onRecord) {
  return h('div', { class: 'gest' },
    ...PRESETS.map((p) => h('button', { class: tpl?.preset === p.id ? 'on' : '', onclick: () => onPick(p) }, h('b', {}, p.icon), p.label)),
    h('button', { class: 'wide' + (tpl && !tpl.preset ? ' on' : ''), onclick: onRecord }, '🎥 ', tpl && !tpl.preset ? '重新錄我的動作' : '都不是，錄自己的動作（約 15 秒）'));
}

function renderNew(box) {
  $('hud').hidden = true;
  const make = async (p) => {
    const id = newCustomId();
    await save((s) => {
      s.custom ||= [];
      s.custom.push({ id, name: p.label, tpl: presetTpl(p.id), mode: 'popup', size: 0.6, durationMs: 2200, side: 'right', quality: null, warn: [] });
      s.reactions[id] = { enabled: true, threshold: 0.5, image: null, sound: null };
      delete s.catStash?.custom; // 整類關著的話，新增就當作要打開
    });
    openId = id; renderDetail(); renderSaveBar();
  };
  box.replaceChildren(h('div', { class: 'panel' },
    h('button', { class: 'back', onclick: closeDetail }, '‹ 返回'),
    h('div', { class: 'ptitle' }, '做什麼動作時觸發？'),
    h('div', { class: 'psub' }, '點一個手勢就好，不用錄。下一步再放圖片和音效。'),
    presetGrid(null, make, () => renderRecorder(box, null))));
}

function renderCustom(box, r) {
  const id = r.id, cust = S.custom.find((x) => x.id === id), c = C(id);
  const upd = (patch) => save((s) => { const x = s.custom.find((y) => y.id === id); if (x) Object.assign(x, patch); }).then(() => { if (openId === id) renderDetail(); });
  const setR = (patch) => save((s) => { s.reactions[id] = { ...s.reactions[id], ...patch }; }).then(() => { if (openId === id) renderDetail(); });
  const f = (key) => r.settings.find((x) => x.key === key);
  const seg = (cls, opts, cur, on) => h('div', { class: 'seg ' + cls }, ...opts.map(([v, t, hint]) => h('button', { class: v === cur ? 'on' : '', title: hint, onclick: () => on(v) }, t)));
  const name = h('input', { type: 'text', value: cust.name || '', maxlength: '20', 'aria-label': '特效名稱' });
  name.onchange = () => upd({ name: name.value.trim() || '自訂特效' });
  const mode = cust.mode || 'popup', preset = presetOf(cust.tpl);
  const both = h('input', { type: 'file', accept: 'image/*,audio/*', multiple: true, style: 'display:none' });
  both.onchange = () => both.files.length && assignFiles(id, [...both.files]);
  const thr = c.threshold ?? 0.5, level = [0.35, 0.5, 0.7].reduce((a, b) => (Math.abs(b - thr) < Math.abs(a - thr) ? b : a));
  const recorder2 = () => renderRecorder(box, cust);
  const panel = h('div', { class: 'panel' },
    h('button', { class: 'back', onclick: closeDetail }, '‹ 返回'),
    h('div', { class: 'hero editable', title: c.image ? '點一下調整圖片' : '點一下選圖片', onclick: (e) => { if (e.target.closest('.chk')) return; if (c.image && mode === 'popup') openViewModal(r); else both.click(); } },
      check(id), thumb(id, r), h('span', { class: 'edit-tag' }, !c.image ? '＋ 放圖片' : mode === 'popup' ? '✎ 編輯大小' : '換圖片')),
    h('div', { style: 'margin-top:12px' }, name),
    h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: () => engine()?.fire(id) }, '▶ 試播一次'),
      h('button', { class: 'ghost', onclick: () => sharePack([id], cust.name) }, '📦 分享給朋友')),
    h('div', { class: 'sec' }, h('h4', {}, '1. 圖片和音效'),
      c.image && c.sound ? null : h('div', { class: 'psub' }, '把圖片和音檔一起拖進這裡，會自動分好。'),
      uploader(id, f('image')),
      c.image && mode === 'popup' ? h('button', { class: 'ghost', onclick: () => openViewModal(r) }, '✎ 調整圖片大小與位置') : null,
      uploader(id, f('sound')), both),
    h('div', { class: 'sec' }, h('h4', {}, '2. 怎麼出現'),
      seg('', CUSTOM_MODES.map((m) => [m.id, m.label, m.hint]), mode, (v) => upd({ mode: v })),
      mode !== 'fly' ? null : h('div', { class: 'f' }, h('label', {}, '從哪邊飛進來'), seg('seg3', [['left', '左邊'], ['bottom', '下面'], ['right', '右邊']], cust.side || 'right', (v) => upd({ side: v }))),
      mode === 'popup' || mode === 'full' ? null : rangeField('圖片大小', cust.size ?? 0.6, { min: 0.2, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%', onchange: (v) => upd({ size: v }) }),
      rangeField('顯示多久', (cust.durationMs ?? 2200) / 1000, { min: 1, max: 8, step: 0.5, fmt: (v) => Number(v).toFixed(1) + ' 秒', onchange: (v) => upd({ durationMs: v * 1000 }) })),
    h('div', { class: 'sec' }, h('h4', {}, '3. 觸發動作'),
      presetGrid(cust.tpl, (p) => upd({ tpl: presetTpl(p.id), quality: null, warn: [], ...(PRESETS.some((x) => x.label === cust.name) ? { name: p.label } : {}) }), recorder2),
      preset?.note ? h('div', { class: 'warn' }, preset.note) : null,
      cust.quality != null ? h('div', { class: 'psub', style: 'margin-top:8px' }, '辨識清楚度（跟平常的差別）', h('div', { class: 'qbar' }, h('i', { style: `width:${Math.round(cust.quality * 100)}%` }))) : null,
      ...(cust.warn || []).map((w) => h('div', { class: 'warn' }, w)),
      h('div', { class: 'f' }, h('label', {}, '多容易觸發'), seg('seg3', [[0.35, '容易', '比個大概就觸發，可能誤觸'], [0.5, '剛好'], [0.7, '嚴格', '要比得很標準才觸發']], level, (v) => setR({ threshold: v })))),
    h('div', { class: 'acts' }, h('button', { class: 'danger', onclick: async () => {
      if (!confirm(`刪除「${cust.name}」？`)) return;
      await save((s) => { s.custom = s.custom.filter((x) => x.id !== id); delete s.reactions[id]; });
      closeDetail();
    } }, '刪除這個特效')));
  panel.addEventListener('drop', (e) => {
    const fs = [...(e.dataTransfer?.files || [])];
    if (e.defaultPrevented || !fs.length || fs.some(isPack)) return;
    e.preventDefault(); assignFiles(id, fs);
  });
  box.replaceChildren(panel);
  showHud(id);
}

// ---------- 特效包：匯出／匯入（0.23.0）----------
const isPack = (f) => /\.json$/i.test(f.name) || f.type === 'application/json';
function download(data, name) {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: name.replace(/[\\/:*?"<>|]/g, '') });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const sharePack = (ids, name) => { download(makePack(S, ids), `特效包 ${name}.json`); flashSaved('已下載特效包，把檔案傳給朋友就能匯入'); };
async function importPack(file) {
  try {
    if (file.size > 200e6) throw new Error('檔案太大');
    let data; try { data = JSON.parse(await file.text()); } catch { throw new Error('這不是 Reaction Cam 的特效包'); }
    const items = readPack(data);
    let ids = [];
    await save((s) => { ids = addItems(s, items); });
    if (openId) closeDetail();
    catIdx = 3; renderCats(); renderSaveBar();
    flashSaved(ids.length ? `已加入 ${ids.length} 個特效` : '這些特效你都有了');
  } catch (e) { alert('匯入失敗：' + (e.message || e)); }
}
function pickPack() {
  const inp = h('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = () => inp.files[0] && importPack(inp.files[0]);
  inp.click();
}
// 檔案拖到頁面任何地方：特效包就匯入；其他的至少不要讓瀏覽器跳走
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  const f = [...(e.dataTransfer?.files || [])].find(isPack);
  if (f) importPack(f);
});

// 畫面下方的分數條（這個動作現在幾分、門檻在哪）
let hudTimer = null;
function showHud(id) {
  const hud = $('hud');
  hud.hidden = false;
  const fill = h('div', { class: 'fill' }), thr = h('div', { class: 'thr' }), txt = h('span', {});
  hud.replaceChildren(h('div', { style: 'display:flex;justify-content:space-between' }, h('b', {}, '現在的分數'), txt), h('div', { class: 'bar' }, fill, thr));
  clearInterval(hudTimer);
  hudTimer = setInterval(() => {
    if (openId !== id) return clearInterval(hudTimer);
    const e = engine(); const st = e?.states.find((x) => x.r.id === id);
    if (!st) { txt.textContent = '等待攝影機…'; return; }
    const t = e.cfg(id).threshold ?? 0.5, max = Math.max(1.2, t * 1.6);
    fill.style.width = Math.min(100, (st.score / max) * 100) + '%';
    fill.classList.toggle('on', st.score >= t);
    thr.style.left = (t / max) * 100 + '%';
    txt.textContent = e.lastFrame ? `${st.score.toFixed(2)}／門檻 ${t.toFixed(2)}${st.score >= t ? '  ✓ 成立' : ''}` : '等待攝影機…';
  }, 100);
}

// ---------- 錄製自訂動作 ----------
let rec = null; // { cancel }
function stopRecording(silent) {
  const e = engine();
  if (rec) { rec.cancelled = true; rec = null; }
  if (e) { e.recording = false; e.force = null; }
  if (!silent) $('cue').hidden = true;
  $('cue').hidden = true;
}

function cue(big, text, prog) {
  const c = $('cue'); c.hidden = false;
  const kids = [];
  if (big != null) kids.push(h('b', {}, String(big)));
  kids.push(h('span', {}, text));
  if (prog != null) kids.push(h('div', { class: 'prog' }, h('i', { style: `width:${Math.round(prog * 100)}%` })));
  c.replaceChildren(...kids);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function collect(ms, label, sink, onFrame) {
  const e = engine();
  const fn = (frame) => { sink.push(extract(frame)); onFrame?.(frame); };
  e.listeners.add(fn);
  const t0 = performance.now();
  try {
    while (performance.now() - t0 < ms) {
      if (rec?.cancelled !== false) throw new Error('cancel');
      cue(null, label, (performance.now() - t0) / ms);
      await sleep(80);
    }
  } finally { e.listeners.delete(fn); }
}

function renderRecorder(box, cust) {
  const e = engine();
  if (e) e.force = { hands: true, pose: true }; // 先開始載入手部、身體模型
  $('hud').hidden = true;
  const name = h('input', { type: 'text', value: cust?.name || '', placeholder: '比讚', maxlength: '20' });
  const msg = h('div', { class: 'msg' });
  const go = h('button', { class: 'primary' }, '開始錄製');
  go.onclick = async () => {
    const e = engine();
    if (!e?.lastFrame) { msg.textContent = '先開啟攝影機（畫面上的按鈕），等右上角顯示「偵測中」'; return; }
    const nm = name.value.trim() || cust?.name || '自訂動作';
    go.disabled = true; msg.textContent = '';
    rec = { cancelled: false };
    const act = [], base = [];
    const hits = new Map(); // 別的反應在錄的時候也成立 → 可能會互搶
    e.recording = true;
    try {
      for (let k = 1; k <= 3; k++) {
        for (let n = 3; n >= 1; n--) { if (rec?.cancelled !== false) throw new Error('cancel'); cue(n, `第 ${k}／3 次：準備比出「${nm}」${k > 1 ? '（換個角度或位置）' : ''}`); await sleep(700); }
        await collect(2000, `第 ${k}／3 次：維持住！`, act, () => {
          for (const st of e.states) if (!st.r.custom && e.cfg(st.r.id).enabled !== false && st.score >= (st.thr ?? 0.5)) hits.set(st.r.id, (hits.get(st.r.id) || 0) + 1);
        });
      }
      cue('✓', '很好！接下來放輕鬆，正常坐著、隨便動一動'); await sleep(1600);
      await collect(5000, '正常坐著，隨便動一動（不要做剛剛的動作）', base);
      const res = buildTemplate(act, base);
      if (res.error) { cue('！', res.error); await sleep(2200); msg.textContent = res.error; return; }
      const conflicts = [...hits].filter(([, n]) => n >= act.length * 0.25).map(([id]) => R(id)?.name).filter(Boolean);
      const warn = [...res.warn];
      if (conflicts.length) warn.push(`錄的時候「${conflicts.join('」「')}」也成立了，兩個可能會互搶；可以到那個反應把勾勾關掉`);
      const id = cust?.id || newCustomId();
      await save((s) => {
        s.custom ||= [];
        const prev = s.custom.find((x) => x.id === id);
        const item = { ...(prev || { mode: 'popup', size: 0.6, durationMs: 2200, side: 'right' }), id, name: nm, tpl: res.tpl, quality: res.quality, warn };
        if (prev) Object.assign(prev, item); else s.custom.push(item);
        s.reactions[id] = { enabled: true, threshold: 0.5, image: null, sound: null, ...(s.reactions[id] || {}) };
      });
      cue('🎉', '錄好了！現在比比看'); await sleep(1300);
      openId = id; catIdx = 3;
    } catch (err) {
      if (err.message !== 'cancel') { msg.textContent = '錄製失敗：' + (err.message || err); console.warn(err); }
    } finally {
      const done = rec && !rec.cancelled;
      stopRecording(true);
      go.disabled = false;
      if (done && openId !== 'new') { renderSaveBar(); document.body.className = 'cat-custom'; renderDetail(); }
    }
  };
  box.replaceChildren(h('div', { class: 'panel' },
    h('button', { class: 'back', onclick: closeDetail }, '‹ 返回'),
    h('div', { class: 'hero' }, h('div', { class: 'thumb' }, cust ? '🔁' : '＋')),
    h('div', { class: 'ptitle' }, cust ? `重新錄製「${cust.name}」` : '新增自訂動作'),
    h('div', { class: 'psub' }, '錄一個「停住不動」的姿勢，例如比讚、比 YA、摀嘴、雙手比愛心。'),
    h('div', { class: 'sec' }, h('h4', {}, '動作名稱'), name),
    h('div', { class: 'sec' }, h('h4', {}, '怎麼錄（約 15 秒）'),
      h('ol', { class: 'steps' }, h('li', {}, '倒數 3 秒後比出動作，維持 2 秒'), h('li', {}, '總共 3 次，每次稍微換一下角度或位置'), h('li', {}, '最後正常坐著、隨便動 5 秒（讓它知道平常的你長怎樣）')),
      h('div', { class: 'acts' }, go), msg,
      h('div', { class: 'psub', style: 'margin-top:8px' }, '小技巧：手要整隻在畫面裡；燈光亮一點比較準。錄好後可以選圖片、音效和呈現方式。'))));
}

// ---------- 狀態膠囊 ----------
function pillUpdate() {
  const a = app(), e = a?.engine, d = a?.detector, pill = $('pill');
  let cls = '', text = '還沒開攝影機';
  if (e?.pipelines.length) {
    if (!e.enabled) { cls = 'bad'; text = '已停用'; }
    else if (d.status === 'ready') { cls = 'ok'; text = e.recording ? '錄製中' : '偵測中'; }
    else if (d.status === 'error') { cls = 'bad'; text = '偵測器出錯'; }
    else { cls = 'wait'; text = '模型載入中…'; }
  }
  pill.className = 'pill ' + cls;
  pill.lastChild.textContent = text;
  if (!$('pop').hidden) popFill();
  if (CATS[catIdx].id === 'board') { favBar.update(); board.update(); }
  // 有反應觸發 → 對應的卡片亮一下
  for (const st of e?.states || []) {
    if (st._seen === undefined) st._seen = st.fired;
    if (st.fired !== st._seen) {
      st._seen = st.fired;
      const card = $('grid').querySelector(`.card[data-id="${st.r.id}"]`);
      if (card) { card.classList.add('hit'); setTimeout(() => card.classList.remove('hit'), 700); }
    }
  }
}
function popRows() {
  const a = app(), e = a?.engine, d = a?.detector, f = e?.lastFrame;
  const row = (k, v) => h('div', { class: 'row' }, h('span', {}, k), h('span', {}, v));
  const STATUS = { waiting: '等待載入', loading: '載入中', ready: '就緒', error: '出錯' };
  return [
    row('版本', VERSION),
    ...(e?.previewAxes ? [row('3D 定位', Object.keys(f?.anchors || {}).length + ' 點 · 紅 X 綠 Y 藍 Z')] : []),
    row('偵測器', d ? (STATUS[d.status] || d.status) + (d.status === 'ready' ? ` · ${d.fps.toFixed(0)} 次/秒` : '') : '—'),
    row('輸入 / 推論', d && e?.pipelines.length ? `${d.size} · ${d.inferMs.toFixed(0)} ms` : '—'),
    row('手部偵測', d && e?.pipelines.length ? `${d.handFps.toFixed(1)} 次/秒` : '—'),
    row('臉', f ? (f.face ? '有' : '沒看到') : '—'),
    row('手', f ? `${(f.hands || []).length} 隻` : '—'),
    row('身體', e?.needsPose() ? (f?.pose ? '有' : '沒看到') : '沒用到'),
    row('攝影機', e?.pipelines.length ? (e.pipelines[0].mode || '已接管') : '還沒開'),
    row('音效', a?.mixer?.ctx ? (a.mixer.ctx.state === 'running' ? '可以播' : '被暫停（點一下畫面）') : '還沒啟動'),
    ...(e?.errors.length ? [h('div', { class: 'warn' }, e.errors.at(-1))] : []),
  ];
}
function popFill(full) {
  const pop = $('pop');
  if (!full && pop.firstChild?.classList?.contains('rows')) { pop.firstChild.replaceChildren(...popRows()); syncPopBtns(); return; }
  const a = app();
  const bones = h('button', { class: 'ghost', id: 'bones', onclick: async () => {
    await save((s) => { s.previewSkeleton = !s.previewSkeleton; });
    syncPopBtns();
  } });
  const axes = h('button', { id: 'tracking-axes', class: 'ghost', onclick: () => {
    engine().previewAxes = !engine().previewAxes;
    syncPopBtns();
  } });
  const adv = h('button', { class: 'ghost', onclick: () => a?.panel?.toggle?.() }, '進階面板');
  const opt = h('button', { class: 'ghost', onclick: () => chrome.runtime.openOptionsPage() }, '設定頁');
  pop.replaceChildren(
    h('div', { class: 'rows' }, ...popRows()),
    h('div', { class: 'btns' }, bones, axes, h('button', { class: 'ghost', onclick: () => { pop.hidden = true; showLab(); } }, '動作回放'), adv, opt));
  syncPopBtns();
}
function syncPopBtns() {
  const axis = $('tracking-axes');
  if (axis) {
    axis.textContent = engine().previewAxes ? '隱藏 3D 定位' : '顯示 3D 定位';
    axis.setAttribute('aria-pressed', String(engine().previewAxes));
  }
  const b = $('bones');
  if (!b) return;
  b.textContent = S?.previewSkeleton ? '隱藏骨架' : '顯示骨架';
  b.setAttribute('aria-pressed', String(!!S?.previewSkeleton));
}
// 拍背景（0.12.4，跟 Meet 面板的同一個功能）：倒數 3 秒後整張畫面當背景，倒數顯示在畫面中間
function shootPlate() {
  const e = engine(); if (!e?.scene) return;
  e.scene.captureIn(3000);
  const pb = $('plate'); pb.classList.add('busy'); setTimeout(() => pb.classList.remove('busy'), 3000);
  const c = $('cue'), t0 = performance.now();
  let last = 0;
  c.hidden = false;
  const tick = () => {
    const left = Math.ceil((3000 - (performance.now() - t0)) / 1000);
    if (left > 0) {
      if (left !== last) { last = left; c.replaceChildren(h('b', {}, String(left)), h('span', {}, '請離開鏡頭範圍')); }
      setTimeout(tick, 100);
    } else {
      c.replaceChildren(h('b', {}, '✓'), h('span', {}, '背景拍好了，可以回來了'));
      setTimeout(() => { c.hidden = true; }, 1500);
    }
  };
  tick();
}
$('pill').onclick = (ev) => { ev.stopPropagation(); const p = $('pop'); p.hidden = !p.hidden; if (!p.hidden) popFill(true); };
document.addEventListener('click', (ev) => { if (!$('pop').hidden && !$('pop').contains(ev.target)) $('pop').hidden = true; });
setInterval(pillUpdate, 200);

// ---------- 存檔資料夾 ----------
const hasStuff = (s) => (s.custom || []).length > 0 || (s.combos || []).length > 0 || Object.values(s.reactions || {}).some((c) => c.image || c.sound);
async function renderSaveBar() {
  const bar = $('savebar');
  const mine = (S.custom || []).length;
  const backup = !mine ? null : h('button', { class: 'ghost', onclick: () => sharePack(null, '我的全部自訂') }, '全部匯出');
  const show = (text, ...btns) => bar.replaceChildren(h('span', {}, text), ...btns.filter(Boolean));
  if (!folder.supported()) return mine ? show('💾 特效只存在這個瀏覽器裡，匯出一份比較保險。', backup) : bar.replaceChildren();
  const st = await folder.folderStatus();
  const pick = async () => {
    try {
      const hd = await folder.linkFolder();
      const old = await folder.readBackup(hd);
      // 資料夾裡有舊存檔：現在是空的就整份拿回來，不是空的就把缺的補進來（不會蓋掉任何一邊）
      await restore(old);
    } catch (e) { if (e.name !== 'AbortError') alert('沒辦法使用這個資料夾：' + (e.message || e)); }
    renderSaveBar();
  };
  if (st.state === 'ok') show(`💾 自動備份中：「${st.name}」資料夾`, h('button', { class: 'ghost', onclick: pick }, '換資料夾'), backup);
  else if (st.state === 'ask') show(`💾 備份暫停了，「${st.name}」資料夾要再允許一次`, h('button', { class: 'primary', onclick: async () => { if (await folder.allowAgain()) await restore(await folder.readBackup(await folder.folderHandle())); renderSaveBar(); } }, '繼續備份'), backup);
  else if (!hasStuff(S)) show('重新安裝過，東西不見了嗎？', h('button', { class: 'primary', onclick: pick }, '從備份資料夾找回'));
  else show('⚠️ 還沒備份：移除擴充或清除瀏覽資料，特效就會不見。', h('button', { class: 'primary', onclick: pick }, '選資料夾自動備份'), backup);
}
// 把存檔併回來再存一次。old 是 null 就只是存檔。
async function restore(old) {
  let n = 0; const empty = !hasStuff(S);
  await save((s) => {
    if (!old) return;
    if (empty) { const o = mergeSettings(old.settings); n = 1; Object.assign(s, o); } else n = mergeBackup(s, old.settings);
  });
  if (n) { if (!openId) renderCats(); flashSaved('已從備份資料夾找回'); }
}

// ---------- 攝影機 ----------
// 手機瀏覽器（尤其 iPhone）只允許在「使用者點擊的當下」啟動音效，之後觸發的效果才有聲音（0.12.4）。
// 開攝影機那一下先解鎖；之後每次點畫面也檢查一次（來電、切 App 回來可能又被暫停）。
function unlockAudio() {
  const m = app()?.mixer; if (!m) return;
  const ctx = m.ensure();
  if (ctx.state !== 'running') ctx.resume();
  if (!m._unlocked) {
    m._unlocked = true;
    const b = ctx.createBuffer(1, 1, ctx.sampleRate), src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start(0);
  }
}
document.addEventListener('pointerdown', () => { if (app()?.mixer?.ctx?.state !== 'running') unlockAudio(); }, { capture: true });

let camStream = null;
async function openCam() {
  unlockAudio();
  $('err').textContent = '';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true });
    camStream = s;
    $('v').srcObject = new MediaStream(s.getVideoTracks());
    $('start').style.display = 'none';
  } catch (e) { $('err').textContent = '打不開攝影機：' + (e.message || e); $('start').style.display = ''; }
  syncControls();
}
// 關鏡頭：真的停掉攝影機和麥克風（燈會熄），再開就重新要一次
function closeCam() {
  if (!camStream) return;
  recorder.camClosing();
  for (const t of camStream.getTracks()) { try { t.stop(); } catch {} }
  camStream = null;
  $('v').srcObject = null;
  const e = engine(); if (e) { e.pipelines.length = 0; e.tracking.reset(); e.lastFrame = null; } // 試鏡頁自己的狀態膠囊用；重開時管線會重新登記
  // 第一次用畫面中間的按鈕開；之後開關都用下面的控制列，中間不再顯示（0.14.6）
  syncControls();
}
$('go').onclick = openCam;

// ---------- 畫面下方的常用控制（0.14.4）----------
function setMirror(on) { $('v').classList.toggle('mirror', on); syncControls(); }
function showVolume(v) {
  const r = $('vol'); r.value = v;
  r.style.setProperty('--p', (v / Number(r.max)) * 100 + '%');
  $('vol-txt').textContent = Math.round(v * 100) + '%';
}
// 0.15.0 畫面亮度：只調試鏡頁顯示（CSS filter），傳出去的畫面不變
function showBrightness(v) {
  const r = $('bri'); r.value = v;
  r.style.setProperty('--p', ((v - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100 + '%');
  $('bri-txt').textContent = Math.round(v * 100) + '%';
  $('v').style.filter = Math.abs(v - 1) < 0.001 ? '' : `brightness(${v})`;
}
function syncControls() {
  const on = !!camStream, cam = $('cam');
  cam.classList.toggle('off', !on); cam.classList.toggle('on', on);
  cam.setAttribute('aria-label', on ? '關閉鏡頭' : '開啟鏡頭');
  $('cam-txt').textContent = on ? '關鏡頭' : '開鏡頭';
  const m = $('v').classList.contains('mirror'), mir = $('mir');
  mir.classList.toggle('on', m); mir.setAttribute('aria-pressed', String(m));
  mir.title = '鏡像只改這裡的顯示（像 Meet 的自己畫面）；別人看到的還是沒有鏡像';
  $('plate').disabled = !on;
}
$('cam').onclick = () => (camStream ? closeCam() : openCam());
$('plate').onclick = () => shootPlate();
$('mir').onclick = () => { const on = !S.mirror; setMirror(on); save((s) => { s.mirror = on; }); };
$('vol').oninput = () => showVolume(Number($('vol').value));
$('vol').onchange = () => { const v = Number($('vol').value); save((s) => { s.sfxVolume = v; }); };
$('bri').oninput = () => showBrightness(Number($('bri').value));
$('bri').onchange = () => { const v = Number($('bri').value); save((s) => { s.previewBrightness = v; }); };
syncControls();

const showLab = motionLab(engine(), $('v'), () => S);
mountSkeleton($('v'), engine(), () => S?.previewSkeleton);
const recorder = mountRecorder({ video: $('v'), button: $('recbtn'), menu: $('recmenu'), list: $('clips'), mixer: app().mixer, getCam: () => camStream });
const armor=mountArmor($('v'),engine(),()=>C('armor'));

// ---------- 開始 ----------
chrome.storage.local.get(STORAGE_KEY, async (res) => {
  S = mergeSettings(res[STORAGE_KEY]);
  setMirror(!!S.mirror); showVolume(S.sfxVolume ?? 1); showBrightness(S.previewBrightness ?? 1.15);
  await refreshShown();
  renderCats();
  renderSaveBar();
  // 設定頁或 Meet 面板改過的東西，開試鏡頁時也同步寫進存檔資料夾
  if ((await folder.folderStatus()).state === 'ok') {
    // 瀏覽器裡是空的、資料夾裡有 → 自動找回，不要拿空的蓋掉備份
    const old = hasStuff(S) ? null : await folder.readBackup(await folder.folderHandle());
    if (old && hasStuff(old.settings)) { await restore(old); renderSaveBar(); } else folder.scheduleWrite(S);
  }
});
chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area !== 'local' || !ch[STORAGE_KEY]) return;
  if (isMine(ch[STORAGE_KEY].newValue)) return;
  S = mergeSettings(ch[STORAGE_KEY].newValue);
  setMirror(!!S.mirror); showVolume(S.sfxVolume ?? 1); showBrightness(S.previewBrightness ?? 1.15);
  await refreshShown();
  if (!openId) renderGrid();
});

// ---------- 全螢幕（0.12.2）----------
// 有支援就用真的全螢幕；iPhone Safari 不支援元素全螢幕，改成 CSS 蓋滿視窗。按 F 切換、Esc 離開。
{
  const st = $('stage'), btn = $('fs');
  const real = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canReal = !!(st.requestFullscreen || st.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const isOn = () => !!real() || st.classList.contains('fs');
  const sync = () => { const on = isOn(); btn.textContent = on ? '✕' : '⛶'; btn.setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); document.body.classList.toggle('fs-lock', on); };
  const toggle = async () => {
    if (real()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (st.classList.contains('fs')) st.classList.remove('fs');
    else if (canReal) { try { await (st.requestFullscreen || st.webkitRequestFullscreen).call(st); } catch { st.classList.add('fs'); } }
    else st.classList.add('fs');
    sync();
  };
  btn.onclick = (ev) => { ev.stopPropagation(); toggle(); };
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  window.addEventListener('keydown', (ev) => {
    if (ev.target.closest?.('input, textarea')) return;
    if (ev.key === 'f' || ev.key === 'F') toggle();
    else if (ev.key === 'Escape' && st.classList.contains('fs')) { st.classList.remove('fs'); sync(); }
  });
}
