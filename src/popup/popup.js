// 設定彈窗。反應的設定專案全部從 reactions/*.js 的 settings 欄位自動生成。
import reactions from '../reactions/index.js';
import { STORAGE_KEY, mergeSettings, holdScale, stamp, isMine } from '../lib/settings.js';
import { layoutImage, DEFAULT_VIEW } from '../effects/image-layout.js';
import { effects } from '../effects/index.js';
import { builtinSounds } from '../effects/sounds.js';
import { withBundled, findBundledFile } from '../lib/bundled.js';

// 素材資料夾裡找到的檔案（只拿來顯示，不寫進儲存空間）
let folder = { reactions: {} };
const src = (r, key) => s.reactions[r.id][key] || folder.reactions[r.id]?.[key] || null;
const fromFolder = (r, key) => !s.reactions[r.id][key] && !!folder.reactions[r.id]?.[key];

let s = null;
const IN_TAB = document.body.dataset.mode === 'tab';
// 自己存的變更不要再觸發重新整理（否則畫面上的編輯器會拿到舊的設定物件）
const save = () => chrome.storage.local.set({ [STORAGE_KEY]: stamp(s) });

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e[k] = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  for (const k of kids) if (k) e.append(k);
  return e;
}

function toggle(label, key) {
  const cb = el('input', { type: 'checkbox' });
  cb.checked = !!s[key];
  cb.onchange = () => { s[key] = cb.checked; save(); if (key === 'enabled') setTimeout(tabStatus, 400); };
  return el('label', { class: 'row' }, el('span', { text: label }), cb);
}

// 備份：把所有設定（含圖片、音效）存成一個檔；還原：讀回來。只在設定分頁顯示。
function backupRow() {
  const exp = el('button', { text: '💾 備份設定（含圖片音效）', onclick: () => {
    const blob = new Blob([JSON.stringify({ app: 'reaction-cam', version: 1, settings: s })], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `reaction-cam-備份-${new Date().toISOString().slice(0, 10)}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } });
  const inp = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  inp.onchange = async () => {
    try {
      const data = JSON.parse(await inp.files[0].text());
      if (data.app !== 'reaction-cam' || !data.settings) throw new Error('不是 Reaction Cam 的備份檔');
      s = mergeSettings(data.settings); await save(); render();
      alert('還原完成');
    } catch (e) { alert('還原失敗：' + e.message); }
  };
  const imp = el('button', { text: '📂 從備份還原', onclick: () => inp.click() });
  return el('div', { class: 'row' }, exp, imp, inp);
}

// 設定頁最上面：素材資料夾檢查（每個反應的圖片／音效找到了沒、有沒有被上傳的蓋過去）
async function folderCheck() {
  const box = document.getElementById('foldercheck');
  if (!box || !IN_TAB) return;
  const rows = [];
  for (const r of reactions) {
    const cells = [];
    for (const f of (r.settings || []).filter((x) => x.type === 'image' || x.type === 'audio')) {
      const hit = await findBundledFile(r, f);
      const uploaded = !!s.reactions[r.id][f.key];
      const label = (f.type === 'image' ? '圖' : '音') + (f.assetName ? `（${f.assetName}）` : f.assetSuffix ? `（${f.assetSuffix}）` : '');
      cells.push(el('td', { class: hit ? (uploaded ? 'over' : 'yes') : 'no', title: hit ? hit.file : '' },
        hit ? (uploaded ? `${label} ✓ 找到（但目前用上傳的）` : `${label} ✓ ${hit.file}`) : `${label} ✗ 沒找到`));
    }
    rows.push(el('tr', {}, el('td', {}, el('b', {}, r.asset)), ...cells));
  }
  box.replaceChildren(
    el('h2', { text: '素材資料夾檢查' }),
    el('div', { class: 'muted', text: '把檔案放進擴充資料夾裡的「素材」，檔名＝下表左邊的名字（例如 挑眉.jpg、挑眉.mp3），再到 chrome://extensions 按「重新載入」。上傳過的會優先使用；想改用資料夾的，就在下面按「移除」。' }),
    el('table', { class: 'fc' }, ...rows));
}

function choice(label, key, options) {
  const select = el('select', { name: key }, ...options.map(([value, text]) => el('option', { value, text })));
  select.value = String(s[key]);
  if (select.selectedIndex < 0) select.selectedIndex = 0;
  select.onchange = () => {
    s[key] = options[select.selectedIndex][0];
    save();
  };
  return el('label', { class: 'row' }, el('span', { text: label }), select);
}

function renderGlobal() {
  const g = document.getElementById('global');
  g.replaceChildren();
  if (IN_TAB) g.append(backupRow());
  g.append(el('div', { class: 'row' }, el('button', { text: '🎥 開啟試鏡頁（設定反應、錄自訂動作）', onclick: () => chrome.tabs.create({ url: chrome.runtime.getURL('preview.html') }) })));
  g.append(toggle('啟用', 'enabled'));
  g.append(toggle('在 Meet 顯示除錯面板', 'showDebug'));
  g.append(toggle('音效送進會議（其他人聽得到）', 'mixAudio'));
  g.append(toggle('試鏡頁畫面鏡像顯示（只改顯示，別人看到的不變）', 'mirror'));
  g.append(el('h2', { text: 'AI 辨識設定' }),
    choice('辨識模式（寬度）', 'detectionWidth', [
      ['auto', '自動 · 384–960 px'], [384, '省電 · 384 px'], [640, '標準 · 640 px'],
      [960, '精準 · 960 px'], [1280, '高解析 · 1280 px'],
    ]),
    choice('手部偵測頻率', 'handCadence', [
      ['auto', '自動 · 依動作'], ['every', '每次辨識'], ['alternate', '每兩次辨識一次'],
    ]),
    toggle('試鏡頁顯示骨架（僅自己看得到）', 'previewSkeleton'),
    el('div', { class: 'muted', text: '寬度以鏡頭原始畫面為上限。隔次偵測可能漏掉快速動作，錄製自訂動作時會每次偵測。' }));
  const sfx = el('input', { type: 'range', min: 0, max: 1.5, step: 0.05 });
  const sfxTxt = el('span', { text: `${Math.round((s.sfxVolume ?? 1) * 100)}%` });
  sfx.value = s.sfxVolume ?? 1;
  sfx.oninput = () => { s.sfxVolume = Number(sfx.value); sfxTxt.textContent = `${Math.round(s.sfxVolume * 100)}%`; save(); };
  g.append(el('label', { class: 'row' }, el('span', { text: '音效總音量（別人聽到的也會變）' }), sfx, sfxTxt));
  const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05 });
  vol.value = s.monitorVolume;
  vol.oninput = () => { s.monitorVolume = Number(vol.value); save(); };
  g.append(el('label', { class: 'row' }, el('span', { text: '自己聽到的音量' }), vol));
  const hold = el('input', { type: 'range', min: 100, max: 1000, step: 50 });
  const holdTxt = el('span', { text: `${holdScale(s).toFixed(1)} 倍` });
  hold.value = s.holdMs;
  hold.oninput = () => { s.holdMs = Number(hold.value); holdTxt.textContent = `${holdScale(s).toFixed(1)} 倍`; save(); };
  g.append(el('label', { class: 'row' }, el('span', { text: '動作維持時間倍率' }), hold, holdTxt));
}

async function shrinkImage(file) {
  // 太大的圖先縮到最長邊 1280，存起來比較快
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await c.convertToBlob({ type: file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality: 0.9 });
  return await toDataUrl(blob);
}

const toDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob);
});

function field(r, f) {
  const c = s.reactions[r.id];
  const wrap = el('div', { class: 'field' }, el('div', { class: 'label', text: f.label }));
  if (f.type === 'range') {
    const inp = el('input', { type: 'range', min: f.min, max: f.max, step: f.step });
    const out = el('span', { text: Number(c[f.key]).toFixed(2) });
    inp.value = c[f.key];
    inp.oninput = () => { c[f.key] = Number(inp.value); out.textContent = c[f.key].toFixed(2); save(); };
    wrap.append(el('div', { class: 'row' }, inp, out));  } else if (f.type === 'toggle') {
    const inp = el('input', { type: 'checkbox' });
    inp.checked = c[f.key] !== false;
    inp.onchange = () => { c[f.key] = inp.checked; save(); };
    wrap.replaceChildren(el('label', { class: 'row' }, inp, el('span', { text: f.label })));
  } else if (f.type === 'image' || f.type === 'audio') {
    const file = el('input', { type: 'file', accept: f.type === 'image' ? 'image/*' : 'audio/*' });
    const clear = el('button', { text: '移除', onclick: () => { c[f.key] = null; save(); render(); } });
    if (fromFolder(r, f.key)) wrap.append(el('div', { class: 'folder', text: `📁 使用素材資料夾裡的「${r.asset}」` }));
    if (f.type === 'image') {
      if (src(r, f.key) && IN_TAB) wrap.append(viewEditor(r, f));
      else if (src(r, f.key)) wrap.append(el('img', { class: 'thumb', src: src(r, f.key) }));
      else wrap.append(el('div', { class: 'muted', text: `還沒上傳，會先顯示 🤨 佔位圖（或把圖片放進擴充資料夾的 素材/${r.asset}.jpg）` }));
    } else {
      if (src(r, f.key)) {
        const a = new Audio(src(r, f.key));
        wrap.append(el('div', { class: 'row' }, el('span', { class: 'muted', text: '已設定' }), el('button', { text: '▶ 試聽', onclick: () => { a.currentTime = 0; a.play(); } })));
      } else {
        const fb = f.key === r.effect.soundBack ? r.effect.fallbackSoundBack : f.key === r.effect.soundFire ? r.effect.fallbackSoundFire : r.effect.fallbackSound;
        const file = `素材/${f.assetName || r.asset + (f.assetSuffix || '')}.mp3`;
        wrap.append(el('div', { class: 'muted', text: fb ? `還沒上傳，會先用內建合成音效（或放 ${file}）` : `還沒上傳，就不放音效（或放 ${file}）` }));
      }
    }
    // 彈窗裡開檔案選擇器，彈窗會自己關掉（Chrome 的老問題），所以上傳改到完整設定分頁
    if (!IN_TAB) {
      wrap.append(el('div', { class: 'row' }, el('button', { text: c[f.key] ? '更換…' : '上傳…', onclick: () => chrome.runtime.openOptionsPage() }), c[f.key] ? clear : null));
      return wrap;
    }
    file.onchange = async () => {
      const fl = file.files[0]; if (!fl) return;
      if (f.type === 'audio' && fl.size > 5e6) { alert('音檔請小於 5MB'); return; }
      c[f.key] = f.type === 'image' ? await shrinkImage(fl) : await toDataUrl(fl);
      await save(); render();
    };
    wrap.append(el('div', { class: 'row' }, file, c[f.key] ? clear : null));
  }
  return wrap;
}

// 一次上傳：可同時選圖片和音檔（多選），或直接把檔案拖進這張卡片
async function assignFiles(r, files) {
  const c = s.reactions[r.id];
  const fields = r.settings || [];
  let n = 0;
  for (const type of ['image', 'audio']) {
    const f = fields.find((x) => x.type === type);
    const file = [...files].find((x) => x.type.startsWith(type + '/'));
    if (!f || !file) continue;
    if (type === 'audio' && file.size > 5e6) { alert('音檔請小於 5MB'); continue; }
    c[f.key] = type === 'image' ? await shrinkImage(file) : await toDataUrl(file);
    n++;
  }
  if (!n) { alert('沒找到圖片或音檔，請選 png / jpg / gif / mp3 / wav'); return; }
  await save(); render();
}

function bulkUpload(r, card) {
  if (!IN_TAB) {
    return el('div', { class: 'row' }, el('button', { text: '📁 上傳圖片和音效…', onclick: () => chrome.runtime.openOptionsPage() }));
  }
  const inp = el('input', { type: 'file', multiple: '', accept: 'image/*,audio/*', style: 'display:none' });
  inp.onchange = () => inp.files.length && assignFiles(r, inp.files);
  const zone = el('div', { class: 'drop' },
    el('div', { text: '把圖片和音檔一起拖進來，或' }),
    el('button', { text: '一次選擇兩個檔案…', onclick: () => inp.click() }),
    el('div', { class: 'muted', text: '在檔案視窗裡按住 Ctrl（Mac 是 ⌘）可以同時選兩個' }), inp);
  card.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  card.addEventListener('dragleave', () => zone.classList.remove('over'));
  card.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); assignFiles(r, e.dataTransfer.files); });
  return zone;
}

// 「顯示範圍」編輯器：16:9 的預覽框（跟會議畫面同比例），拖曳移動、滑桿縮放、切換蓋滿／完整顯示
function viewEditor(r, f) {
  const c = s.reactions[r.id];
  const key = f.key + 'View';
  const def = r.effect?.params?.cover === 'contain' ? 'contain' : 'cover';
  let v = { ...DEFAULT_VIEW, fit: def, ...(c[key] || {}) };
  const W = 480, H = 270;
  const cv = el('canvas', { width: W, height: H, class: 'view' });
  const g = cv.getContext('2d');
  const img = new Image();
  img.src = src(r, f.key);
  const draw = () => {
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    if (!img.width) return;
    const L = layoutImage(W, H, img, v);
    g.drawImage(img, W / 2 + L.x, H / 2 + L.y, L.w, L.h);
  };
  img.onload = draw;
  const commit = () => { c[key] = { ...v }; save(); };

  let drag = null;
  cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, v: { ...v } }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => {
    if (!drag || !img.width) return;
    const L = layoutImage(W, H, img, v);
    v.x = drag.v.x - (e.clientX - drag.x) / L.w;
    v.y = drag.v.y - (e.clientY - drag.y) / L.h;
    draw();
  };
  cv.onpointerup = () => { if (drag) { drag = null; commit(); } };
  cv.onwheel = (e) => { e.preventDefault(); v.zoom = Math.min(4, Math.max(0.3, v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); zoom.value = v.zoom; draw(); clearTimeout(cv._t); cv._t = setTimeout(commit, 300); };

  const zoom = el('input', { type: 'range', min: 0.3, max: 4, step: 0.05 });
  zoom.value = v.zoom;
  zoom.oninput = () => { v.zoom = Number(zoom.value); draw(); };
  zoom.onchange = commit;
  const fitBtn = (fit, text) => el('button', { text, onclick: () => { v.fit = fit; v.zoom = 1; zoom.value = 1; draw(); commit(); } });
  const reset = el('button', { text: '重設', onclick: () => { v = { ...DEFAULT_VIEW, fit: def }; zoom.value = 1; zoomTxt.textContent = '1.00 倍'; draw(); commit(); } });
  const zoomTxt = el('span', { text: `${Number(v.zoom).toFixed(2)} 倍` });
  zoom.addEventListener('input', () => { zoomTxt.textContent = `${Number(zoom.value).toFixed(2)} 倍`; });

  // ▶ 預覽：用跟會議裡一模一樣的效果程式，在預覽框播一次彈出＋震動，並播放音效
  const play = el('button', { class: 'play', text: '▶ 預覽彈出效果', onclick: () => {
    const fx = effects[r.effect.type];
    const params = { ...(r.effect.params || {}), view: { ...v } };
    const dur = fx.duration(params);
    playSound(r);
    const t0 = performance.now();
    const frame = (now) => {
      const t = now - t0;
      fakeCamera(g, W, H);
      if (t < dur) { fx.draw(g, W, H, t, params, { image: img }); requestAnimationFrame(frame); }
      else draw();
    };
    requestAnimationFrame(frame);
  } });

  return el('div', { class: 'viewbox' },
    el('div', { class: 'muted', text: '顯示範圍（框內就是會議裡看到的樣子）：拖曳移動、滾輪或滑桿改大小' }),
    cv,
    el('div', { class: 'row' }, el('span', { text: '大小' }), zoom, zoomTxt),
    el('div', { class: 'row' }, fitBtn('cover', '蓋滿畫面'), fitBtn('contain', '完整顯示'), reset),
    el('div', { class: 'row' }, play));
}

// 預覽時的假攝影機畫面（灰色背景＋人形），讓你看得出圖片蓋住多少
function fakeCamera(g, W, H) {
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#5b6270'); grd.addColorStop(1, '#2d313a');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  g.fillStyle = '#9aa1ad';
  g.beginPath(); g.arc(W / 2, H * 0.42, H * 0.16, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(W / 2, H * 1.02, H * 0.42, H * 0.36, 0, 0, Math.PI * 2); g.fill();
}

let previewCtx = null;
async function playSound(r) {
  const c = s.reactions[r.id];
  const key = r.effect.sound;
  try {
    previewCtx ||= new AudioContext();
    let buf = null;
    const sound = key ? src(r, key) : null;
    if (sound) buf = await previewCtx.decodeAudioData(await (await fetch(sound)).arrayBuffer());
    else if (r.effect.fallbackSound && builtinSounds[r.effect.fallbackSound]) buf = builtinSounds[r.effect.fallbackSound](previewCtx);
    if (!buf) return;
    const node = previewCtx.createBufferSource(); node.buffer = buf; node.connect(previewCtx.destination); node.start();
  } catch (e) { console.warn('預覽音效播放失敗', e); }
}

function renderReactions() {
  const box = document.getElementById('reactions');
  box.replaceChildren();
  // 自訂特效（0.23.0）：這裡只開關，內容到試鏡頁改
  for (const cu of s.custom || []) {
    const c = s.reactions[cu.id], on = el('input', { type: 'checkbox' });
    on.checked = c.enabled !== false;
    on.onchange = () => { c.enabled = on.checked; save(); };
    box.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', { text: `自訂：${cu.name}` }), on)));
  }
  for (const r of reactions) {
    const c = s.reactions[r.id];
    const on = el('input', { type: 'checkbox' });
    on.checked = c.enabled !== false;
    on.onchange = () => { c.enabled = on.checked; save(); };
    const card = el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', { text: r.name }), on));
    card.append(bulkUpload(r, card));
    for (const f of r.settings || []) card.append(field(r, f));
    box.append(card);
  }
}

function render() { renderGlobal(); renderReactions(); }

chrome.storage.local.get(STORAGE_KEY, async (res) => {
  s = mergeSettings(res[STORAGE_KEY]);
  render();
  folder = await withBundled({ reactions: {} });
  render();
  folderCheck();
});

// 目前分頁的狀態（在 Meet 分頁點擴充圖示時最有用）
async function tabStatus() {
  const box = document.getElementById('status');
  if (!box || IN_TAB) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const show = (cls, ...kids) => { box.className = 'status ' + cls; box.replaceChildren(...kids); };
  if (!tab) return;
  let st = null;
  try { st = await chrome.tabs.sendMessage(tab.id, { type: 'rc-status' }); } catch {}
  const reload = el('button', { text: '重新整理這個分頁', onclick: () => { chrome.tabs.reload(tab.id); window.close(); } });
  if (!st) return show('warn', el('div', { text: '這個分頁沒有載入 Reaction Cam。' }), el('div', { class: 'muted', text: '如果這是 Google Meet：更新擴充後要重新整理 Meet 分頁（會議中也要）。' }), reload);
  if (!st.page) return show('warn', el('div', { text: 'Reaction Cam 有載入，但頁面部分沒有回應。' }), reload);
  if (st.enabled === false) return show('warn', el('div', { text: `這個分頁：Reaction Cam ${st.version}，但目前是「停用」狀態` }), el('div', { class: 'muted', text: '勾選下面的「啟用」就會立刻開始運作。' }));
  const det = { waiting: '等待載入', loading: '載入中' + (st.stage ? `（${st.stage}）` : ''), ready: '就緒', error: '出錯' }[st.detector] || st.detector;
  const cam = st.cams ? `已接管（${st.mode}，${st.frames} 幀）` : '還沒開攝影機';
  show(st.errors.length ? 'warn' : 'ok',
    el('div', { text: `這個分頁：Reaction Cam ${st.version} 運作中` }),
    el('div', { class: 'muted', text: `偵測器：${det} · 攝影機：${cam} · 麥克風：${st.mic ? '已接管' : '未接管'}` }),
    ...st.errors.map((e) => el('div', { class: 'muted', text: '⚠ ' + e })));
}
tabStatus();
// 別的地方（設定分頁、Meet 面板）改了設定，這裡跟著更新
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[STORAGE_KEY]) return;
  if (isMine(ch[STORAGE_KEY].newValue)) return;
  s = mergeSettings(ch[STORAGE_KEY].newValue);
  render();
});
