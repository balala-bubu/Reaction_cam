import { drawAxes } from './axes.js';
import { h } from '../lib/dom.js';
import { snapshot, validateClip, analyze } from '../lib/motion-clip.js';
import { drawJoints } from './skeleton.js';
import claws from '../effects/claws.js';

export function motionLab(engine, video, settings) {
  const status = h('div', {}, '開啟鏡頭後可記錄 15 秒。只保留手部及身體關鍵點與時間，留在本頁，重新整理即清除。');
  const canvas = h('canvas', { width: 640, height: 360, hidden: true });
  const ctx = canvas.getContext('2d');
  const info = h('div', { class: 'clip-info' });
  const bar = h('input', { type: 'range', min: 0, max: 0, step: 1, value: 0, disabled: true, 'aria-label': '逐格檢查' });
  const rec = h('button', { class: 'primary' }, '開始記錄');
  const play = h('button', { class: 'ghost', disabled: true }, '回放');
  const save = h('button', { class: 'ghost', disabled: true }, '匯出 JSON');
  const file = h('input', { type: 'file', accept: '.json', hidden: true });
  const load = h('button', { class: 'ghost', onclick: () => file.click() }, '載入 JSON');
  const close = h('button', { class: 'ghost' }, '關閉');
  const dialog = h('dialog', { class: 'motion-lab' }, h('strong', {}, '動作回放 · 指槍與金屬爪'), status, canvas, bar,
    info, h('div', { class: 'clip-actions' }, rec, play, save, load, file, close));
  document.body.append(dialog);
  let frames = [], results = [], start = null, timeout, raf, state, origin;
  const stop = () => { cancelAnimationFrame(raf); raf = null; play.textContent = '回放'; };
  function draw(i, reset = false) {
    const f = frames[i], r = results[i];
    if (!f || !r) return;
    bar.value = i;
    const w = canvas.width, height = Math.round(w / f.aspect);
    if (canvas.height !== height) canvas.height = height;
    ctx.fillStyle = '#101b2a'; ctx.fillRect(0, 0, w, height);
    drawJoints(ctx, f, w, height);
    if (engine.previewAxes) drawAxes(ctx, r.anchors, height);
    if (reset || !r.active || !state) { state = {}; origin = f.t; }
    if (r.active) claws.draw(ctx, w, height, reset ? 250 : f.t - origin, settings()?.reactions?.claws || {}, {
      state, now: f.t, phase: 'charge', live: f,
    });
    info.textContent = (f.t / 1000).toFixed(2) + ' 秒  ' + r.events.join('、') + '\n' + r.gun + '\n' + r.claws;
  }
  function ready() {
    stop();
    play.disabled = save.disabled = bar.disabled = !frames.length;
    canvas.hidden = !frames.length;
    if (!frames.length) { status.textContent = '沒有收到資料，請先開啟鏡頭和辨識。'; return; }
    results = analyze(frames, settings());
    const hits = results.flatMap((r, i) => r.events.map(name => (frames[i].t / 1000).toFixed(2) + ' 秒 ' + name));
    status.textContent = frames.length + ' 格 · 依目前設定重新判斷 · ' + (hits.join('、') || '沒有觸發');
    bar.max = frames.length - 1;
    draw(0, true);
  }
  function capture(frame, now) {
    if (now < start || now - start > 15000 || frames.length >= 600) return;
    frames.push(snapshot(frame, now, start));
    status.textContent = '記錄中 · ' + ((now - start) / 1000).toFixed(1) + ' 秒 · ' + frames.length + ' 格';
  }
  function finish() {
    if (start == null) return;
    engine.listeners.delete(capture);
    clearTimeout(timeout); start = null;
    load.disabled = false; rec.textContent = '重新記錄';
    ready();
  }
  rec.onclick = () => {
    if (start != null) return finish();
    if (!video.srcObject || !engine.enabled) { status.textContent = '請先開啟鏡頭和辨識。'; return; }
    stop(); frames = []; results = []; start = performance.now();
    rec.textContent = '停止記錄'; info.textContent = '';
    canvas.hidden = play.disabled = save.disabled = bar.disabled = load.disabled = true;
    engine.listeners.add(capture);
    timeout = setTimeout(finish, 15000);
  };
  video.addEventListener('emptied', finish);
  bar.oninput = () => { stop(); draw(Number(bar.value), true); };
  play.onclick = () => {
    if (raf) return stop();
    ready(); play.textContent = '停止';
    let i = 0;
    const t = performance.now();
    function tick(now) {
      while (i < frames.length && frames[i].t <= now - t) draw(i++);
      if (i < frames.length) raf = requestAnimationFrame(tick);
      else { stop(); draw(frames.length - 1, true); }
    }
    raf = requestAnimationFrame(tick);
  };
  save.onclick = () => {
    const clean = frames.map(f => snapshot(f, f.t, 0));
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, frames: clean })], { type: 'application/json' }));
    h('a', { href: url, download: 'reaction-motion.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    try {
      if (f.size > 5000000) throw Error();
      frames = validateClip(JSON.parse(await f.text()));
      ready();
    } catch { status.textContent = '無法讀取，請選擇 5 MB 以內的動作紀錄。'; }
  };
  close.onclick = () => dialog.close();
  dialog.onclose = () => { finish(); stop(); };
  return () => { if (frames.length && start == null) ready(); dialog.showModal(); };
}
