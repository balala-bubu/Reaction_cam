// 試鏡頁錄影（0.20.0）：錄「鏡頭畫面＋特效」或「整個螢幕／視窗」，錄完讓使用者自己存成檔案。
// 影片只放在這個分頁的記憶體裡（Blob），不寫 storage、不上傳：沒存的話，重新整理或離開就不見（使用者要求）。
import { h } from '../lib/dom.js';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
// 錄視窗時使用者可能改視窗大小；avc3 容許中途換尺寸，avc1 不行
const SCREEN_TYPES = ['video/mp4;codecs=avc3.640028,mp4a.40.2', ...TYPES];

const clock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const stamp = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const sizeText = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(1) + ' MB');

export function mountRecorder({ video, button, menu, list, mixer, getCam }) {
  const canScreen = !!navigator.mediaDevices?.getDisplayMedia;
  const label = button.querySelector('span');
  const clips = [];
  let cur = null;      // 錄影中的那一段 { mode, rec, t0, clean }
  let starting = false;
  let note = '';
  let ready = null;    // 選單打開時先準備好的鏡頭畫面 { src, warm }

  // ---------- 錄什麼 ----------
  // 鏡頭：把試鏡頁看到的疊成一張（影像＋骨架＋鋼鐵人裝甲，含鏡像和亮度）
  function stageSource() {
    const c = document.createElement('canvas');
    c.width = video.videoWidth & ~1; c.height = video.videoHeight & ~1; // H.264 只吃偶數尺寸
    const g = c.getContext('2d', { alpha: false });
    const draw = () => {
      if (!video.videoWidth) return;
      g.save();
      if (video.classList.contains('mirror')) { g.translate(c.width, 0); g.scale(-1, 1); }
      g.drawImage(video, 0, 0, c.width, c.height);
      // 亮度：不用 ctx.filter（每格都很慢、舊 Safari 也沒有）。變亮＝再疊一次加光，變暗＝蓋一層黑
      const b = Number(/brightness\(([\d.]+)\)/.exec(video.style.filter)?.[1] ?? 1);
      if (b > 1) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, b - 1); g.drawImage(video, 0, 0, c.width, c.height); }
      else if (b < 1) { g.globalAlpha = 1 - b; g.fillRect(0, 0, c.width, c.height); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      for (const l of video.parentElement.querySelectorAll('canvas.skeleton')) if (!l.hidden && l.width) g.drawImage(l, 0, 0, c.width, c.height);
      g.restore();
    };
    let raf = 0, last = -1e9;
    // 輸出 30 格／秒就好，不用跟著 60／120Hz 螢幕一直畫
    const tick = (now = performance.now()) => { if (now - last >= 30) { last = now; draw(); } raf = requestAnimationFrame(tick); };
    tick();
    const bg = setInterval(() => { if (document.hidden) draw(); }, 33); // 切到別的分頁時 rAF 會停
    const stream = c.captureStream(30);
    return {
      video: stream.getVideoTracks()[0],
      audio: getCam()?.getAudioTracks()[0], // 麥克風＋音效（mixer 混好的）
      clean() { cancelAnimationFrame(raf); clearInterval(bg); stream.getTracks().forEach((t) => t.stop()); },
    };
  }

  async function screenSource() {
    // 一定要在點擊當下就呼叫，前面不能先 await 別的
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, width: { max: 1920 }, height: { max: 1080 } }, audio: true, systemAudio: 'include', selfBrowserSurface: 'include' });
    const undo = [() => s.getTracks().forEach((t) => t.stop())];
    const sources = [...s.getAudioTracks()];
    try {
      const cam = getCam()?.getAudioTracks()[0];
      // 螢幕聲音裡已經有我們的音效 → 配原始麥克風，音效才不會變兩份；沒有螢幕聲音就用混好的那條
      if (!sources.length && cam?.readyState === 'live') sources.push(cam);
      else {
        const m = await mixer.rawGetUserMedia({ audio: true });
        undo.push(() => m.getTracks().forEach((t) => t.stop()));
        sources.push(...m.getAudioTracks());
      }
    } catch { note = '沒有麥克風權限，這段不會錄到你說話的聲音。'; }
    let audio = null;
    if (sources.length) {
      const ctx = mixer.ensure(), dest = ctx.createMediaStreamDestination();
      const nodes = sources.map((t) => { const n = ctx.createMediaStreamSource(new MediaStream([t])); n.connect(dest); return n; });
      undo.push(() => nodes.forEach((n) => n.disconnect()));
      audio = dest.stream.getAudioTracks()[0];
    }
    return { video: s.getVideoTracks()[0], audio, clean: () => undo.forEach((f) => f()) };
  }

  // 第一次錄影要啟動編碼器，會頓一下 → 選單一打開就先暖機，按下去時才不會卡（0.20.1）
  function prepare() {
    if (ready || !window.MediaRecorder) return;
    try {
      const src = stageSource();
      ready = { src, warm: null };
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      ready.warm = new MediaRecorder(new MediaStream([src.video]), { mimeType: type, videoBitsPerSecond: 8e6 });
      ready.warm.start();
    } catch (e) { console.warn('錄影暖機失敗', e); dropReady(); }
  }
  function takeReady() {
    const r = ready; ready = null;
    try { if (r?.warm?.state === 'recording') r.warm.stop(); } catch { /* 已經停了 */ }
    return r?.src || null;
  }
  const dropReady = () => takeReady()?.clean();
  const closeMenu = () => { menu.hidden = true; dropReady(); };

  // ---------- 開始／停止 ----------
  async function start(mode) {
    if (cur || starting) return;
    starting = true; note = ''; menu.hidden = true;
    if (mode === 'screen') dropReady();
    let src = null;
    try {
      src = mode === 'screen' ? await screenSource() : takeReady() || stageSource();
      const type = (mode === 'screen' ? SCREEN_TYPES : TYPES).find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(new MediaStream([src.video, src.audio].filter(Boolean)), { mimeType: type, videoBitsPerSecond: 8e6 });
      const parts = [], me = { mode, rec, t0: performance.now(), clean: src.clean };
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onerror = (e) => { note = '錄到一半出錯了，只留下前面那段。'; console.warn('錄影出錯', e.error || e); };
      rec.onstop = () => {
        const ms = performance.now() - me.t0;
        clearInterval(me.timer); me.clean(); cur = null; sync();
        const mime = (rec.mimeType || type || 'video/webm').split(';')[0];
        const blob = new Blob(parts, { type: mime });
        if (!blob.size) { note = '沒有錄到畫面，請再試一次。'; render(); return; }
        const clip = { blob, ms, url: URL.createObjectURL(blob), saved: false, name: `ReactionCam_${stamp(new Date())}.${mime === 'video/mp4' ? 'mp4' : 'webm'}` };
        clips.unshift(clip); render(); open(clip);
      };
      src.video.addEventListener('ended', stop); // 按了 Chrome 的「停止分享」
      if (src.video.readyState === 'ended') throw new Error('分享已經停止');
      rec.start(1000);
      cur = me;
      me.timer = setInterval(sync, 250);
    } catch (e) {
      src?.clean();
      note = e.name === 'NotAllowedError' ? '沒有開始錄影：你取消了分享，或電腦還沒允許 Chrome 錄螢幕（Mac 在「系統設定 → 隱私權與安全性 → 螢幕錄製」打開）。' : '沒辦法開始錄影：' + (e.message || e);
    } finally { starting = false; }
    sync(); render();
  }
  function stop() { if (cur && cur.rec.state !== 'inactive') cur.rec.stop(); }

  // ---------- 介面 ----------
  function sync() {
    button.classList.toggle('on', !!cur);
    label.textContent = cur ? `停止 ${clock(performance.now() - cur.t0)}` : '錄影';
    button.setAttribute('aria-label', cur ? '停止錄影' : '開始錄影');
  }
  function download(c) {
    const a = h('a', { href: c.url, download: c.name });
    document.body.append(a); a.click(); a.remove();
    c.saved = true; render();
  }
  function remove(c) {
    clips.splice(clips.indexOf(c), 1);
    URL.revokeObjectURL(c.url); render();
  }
  function open(c) {
    const close = () => bg.remove();
    const save = h('button', { class: 'primary', onclick: () => { download(c); save.textContent = '✓ 已存，再存一次'; } }, '存到我的裝置');
    const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(); } },
      h('div', { class: 'modal recmodal', role: 'dialog', 'aria-label': '錄好的影片' },
        h('h3', {}, `錄好了（${clock(c.ms)}，${sizeText(c.blob.size)}）`),
        h('video', { src: c.url, controls: true, playsinline: true }),
        note ? h('div', { class: 'warn' }, note) : null,
        h('div', { class: 'psub' }, '影片只暫時放在這個分頁，沒有上傳。沒存的話，重新整理或離開就會不見。'),
        h('div', { class: 'acts' }, save,
          h('button', { class: 'ghost', onclick: close }, '關閉'),
          h('button', { class: 'danger', onclick: () => { close(); remove(c); } }, '刪掉'))));
    document.body.append(bg);
  }
  function render() {
    list.replaceChildren(
      note ? h('div', { class: 'warn' }, note) : '',
      ...clips.map((c) => h('div', { class: 'clip' },
        h('span', {}, `🎬 ${clock(c.ms)}・${sizeText(c.blob.size)}${c.saved ? '・已存' : '・還沒存'}`),
        h('button', { class: 'ghost', onclick: () => open(c) }, '看'),
        h('button', { class: 'ghost', onclick: () => download(c) }, '存檔'),
        h('button', { class: 'ghost', 'aria-label': '刪掉這段錄影', onclick: () => remove(c) }, '✕'))));
  }

  button.onclick = (ev) => {
    ev.stopPropagation();
    if (cur) return stop();
    if (!menu.hidden) return closeMenu();
    const cam = !!video.videoWidth && !!getCam();
    menu.replaceChildren(
      h('button', { type: 'button', disabled: !cam, onclick: () => start('stage') }, h('b', {}, '鏡頭畫面'), h('small', {}, cam ? '你和特效、音效，不含按鈕' : '要先開鏡頭')),
      h('button', { type: 'button', disabled: !canScreen, onclick: () => start('screen') }, h('b', {}, '整個螢幕或視窗'), h('small', {}, canScreen ? '接著選要錄哪個畫面' : '這個瀏覽器不支援，請用電腦版')));
    menu.hidden = false;
    if (cam) setTimeout(() => { if (!menu.hidden) prepare(); }, 60); // 先讓選單畫出來
  };
  document.addEventListener('click', (ev) => { if (!menu.contains(ev.target)) closeMenu(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenu(); });
  if (!window.MediaRecorder) { button.disabled = true; button.title = '這個瀏覽器不支援錄影'; }
  sync();
  // 關鏡頭時，正在錄鏡頭畫面就先收尾
  return { camClosing() { closeMenu(); if (cur?.mode === 'stage') stop(); } };
}
