// Meet 畫面右上角的除錯面板。只有你自己看得到（是網頁上的元素，不在攝影機畫面裡）。
// Alt + Shift + R 顯示 / 隱藏。
import { VERSION, msg } from '../lib/ext-id.js';
import { h, css } from '../lib/dom.js';
import { feedbackBox } from './feedback.js';

const PANEL_CSS = `
  :host{all:initial}
  .p{max-height:calc(100vh - 40px);overflow:auto;font:12px/1.5 system-ui,-apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;color:#eee;background:rgba(20,20,24,.88);
     border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px 12px;width:240px;box-shadow:0 6px 20px rgba(0,0,0,.35)}
  .h{display:flex;justify-content:space-between;align-items:center;font-weight:600;margin-bottom:6px}
  .x{cursor:pointer;opacity:.7;border:0;background:none;color:#eee;font-size:14px}
  .s{color:#bbb}.s b{color:#fff;font-weight:500}
  .r{margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.12)}
  .hd{display:flex;justify-content:space-between;cursor:pointer}.hd .sc{color:#aaa;font-variant-numeric:tabular-nums}
  .r .more{display:none}.r.open .more{display:block}.r.fired .name{color:#3ecf6e}
  .name{font-weight:600}
  .on{margin:0 6px 0 0;vertical-align:-2px;cursor:pointer}.r.off .name,.r.off .bar,.r.off .sc{opacity:.4}
  .bar{position:relative;height:6px;background:#333;border-radius:3px;margin:4px 0;overflow:hidden}
  .fill{height:100%;width:0;background:#4c8dff;transition:width .08s}
  .thr{position:absolute;top:-2px;bottom:-2px;width:2px;background:#ffcc00}
  .nums{color:#aaa;font-variant-numeric:tabular-nums}
  .sl{display:flex;align-items:center;gap:6px;color:#bbb;margin-top:4px}.sl input{flex:1}
  .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
  button{font:inherit;color:#fff;background:#3a3f4b;border:0;border-radius:6px;padding:3px 8px;cursor:pointer}
  button:hover{background:#4a5160}
  button:disabled{opacity:.4;cursor:default}
  .fb{margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.12)}.fbt{font-weight:600}.fbs{color:#aaa;margin-top:4px}.fbpick:empty{display:none}.fbpick .fbs{width:100%}
  .hint{color:#888;margin-top:8px}
  .msg{margin-top:6px;color:#ffd666;min-height:0}
`;
const STATUS = { waiting: '等待載入', loading: '模型載入中…', ready: '就緒', error: '出錯' };
const AUDIO = { idle: '尚未啟用', running: '執行中', suspended: '等你點一下頁面' };

export function mountDebugPanel(app) {
  let host = null, root = null, visible = false, timer = null, boxes = [];

  function build() {
    host = document.createElement('div');
    host.id = 'reaction-cam-debug';
    host.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;';
    root = host.attachShadow({ mode: 'open' });
    const top = app.feedback ? feedbackBox(app.feedback) : null;
    boxes = top ? [top] : [];
    const rows = app.engine.states.map(({ r }) =>
      h('div', { class: 'r', dataset: { id: r.id } },
        h('div', { class: 'hd' }, h('span', {}, h('input', { type: 'checkbox', class: 'on', title: '開／關這個反應' }), h('span', { class: 'name' }, r.name)), h('span', { class: 'sc' })),
        h('div', { class: 'bar' }, h('div', { class: 'fill' }), h('div', { class: 'thr' })),
        h('div', { class: 'more' },
          h('div', { class: 'nums' }),
          h('label', { class: 'sl' }, '門檻 ', h('input', { type: 'range', min: '0.1', max: '1.5', step: '0.05' }), h('span', { class: 'tv' })),
          h('div', { class: 'btns' }, r.teach === false ? null : h('button', { 'data-act': 'teach' }, '教它認我的動作'), h('button', { 'data-act': 'fire' }, r.effect.type === 'dust' || r.effect.type === 'teleport' ? '測試（消失／回來）' : '測試觸發')),
          h('div', { class: 'msg' }))));
    if (app.feedback) for (const el of rows) { const b = feedbackBox(app.feedback, el.dataset.id); b.row = el; boxes.push(b); el.querySelector('.more').append(b.el); }
    root.append(css(PANEL_CSS), h('div', { class: 'p' },
      h('div', { class: 'h' }, h('span', {}, `Reaction Cam ${VERSION}`), h('button', { class: 'x', title: '隱藏（Alt+Shift+R）' }, '✕')),
      h('div', { class: 's' }, '偵測器：', h('b', { class: 'det' })),
      h('div', { class: 's' }, '攝影機：', h('b', { class: 'cam' })),
      h('div', { class: 's' }, '臉：', h('b', { class: 'face' }), ' · 手：', h('b', { class: 'hands' })),
      h('div', { class: 's' }, '音效混音：', h('b', { class: 'aud' })),
      h('div', { class: 'vz' },
        h('div', { class: 's' }, '消失特效：', h('b', { class: 'vst' })),
        h('div', { class: 'btns' }, h('button', { 'data-act': 'plate' }, '📷 拍背景（3 秒後）')),
        h('div', { class: 'msg vmsg' })),
      top?.el,
      rows,
      h('div', { class: 'hint' }, '點反應名稱看細節與「教它認我的動作」· Alt+Shift+R 顯示/隱藏')));
    root.querySelector('.x').onclick = () => setVisible(false, true);
    root.querySelector('[data-act=plate]').onclick = () => {
      app.engine.scene.captureIn(3000);
      const t0 = performance.now();
      const vm = root.querySelector('.vmsg');
      vm.dataset.busy = '1';
      setTimeout(() => { delete vm.dataset.busy; }, 6000);
      const tick = () => {
        const left = 3000 - (performance.now() - t0);
        if (left > 0) { vm.textContent = `請離開鏡頭範圍…${Math.ceil(left / 1000)}`; setTimeout(tick, 200); }
        else vm.textContent = app.engine.scene.captureAt ? '等待畫面…（攝影機要開著）' : '背景拍好了，可以回來了';
      };
      tick();
      setTimeout(() => { if (!app.engine.scene.captureAt) vm.textContent = '背景拍好了，可以回來了'; }, 3600);
    };
    for (const el of root.querySelectorAll('.r')) {
      const id = el.dataset.id;
      el.querySelector('.hd').onclick = () => el.classList.toggle('open');
      el.querySelector('[data-act=fire]').onclick = () => app.engine.fire(id);
      const msg = el.querySelector('.msg');
      const teachBtn = el.querySelector('[data-act=teach]');
      if (teachBtn) teachBtn.onclick = async () => {
        const res = await app.engine.teach(id, (label, left) => { msg.textContent = left > 0 ? `${label}（${Math.ceil(left / 1000)}）` : label; });
        if (!res) msg.textContent = '沒看清楚你的臉，請正對鏡頭再試一次';
        else if (!res.ok) msg.textContent = `動作前後差不多（${res.relax.toFixed(2)} → ${res.act.toFixed(2)}），試著動作大一點再教一次`;
        else {
          setThreshold(id, res.threshold);
          msg.textContent = `學好了：放鬆 ${res.relax.toFixed(2)}、動作 ${res.act.toFixed(2)} → 門檻設為 ${res.threshold.toFixed(2)}`;
        }
      };
      const on = el.querySelector('input.on');
      on.onclick = (ev) => ev.stopPropagation(); // 勾選時不要展開／收合
      on.onchange = () => setEnabled(id, on.checked);
      const slider = el.querySelector('input[type=range]');
      slider.oninput = () => setThreshold(id, Number(slider.value));
    }
    document.documentElement.appendChild(host);
  }

  // 0.6.4：個別開關（跟設定頁的勾勾是同一個設定）
  function setEnabled(id, v) {
    app.engine.settings.reactions[id].enabled = v;
    try { app.engine.applySettings(app.engine.settings); } catch {}
    window.postMessage({ type: msg('rc-save-settings'), patch: { reactions: { [id]: { enabled: v } } } }, location.origin);
  }

  function setThreshold(id, v) {
    app.engine.settings.reactions[id].threshold = v;
    window.postMessage({ type: msg('rc-save-settings'), patch: { reactions: { [id]: { threshold: v } } } }, location.origin);
  }

  function update() {
    const e = app.engine, d = app.detector;
    const q = (s) => root.querySelector(s);
    const slow = d.status !== 'ready' && d.status !== 'error' && performance.now() - d.bornAt > 25000;
    q('.det').textContent = (STATUS[d.status] || d.status)
      + (d.status === 'loading' && d.stage ? `（${d.stage}）` : '')
      + (d.status === 'waiting' && slow ? '（偵測器沒有回應：請重新整理頁面）' : '')
      + (d.status === 'loading' && slow ? '（載入很久，請截圖給 Claude）' : '') + (d.status === 'ready' ? ` · ${d.fps.toFixed(0)} 次/秒 · 手 ${d.handFps.toFixed(0)} 次/秒 · ${d.size} · 推論 ${d.inferMs.toFixed(0)}ms` : '') + (d.error ? ` (${d.error.slice(0, 40)})` : '');
    const p = e.pipelines.filter((x) => x.frames > 0);
    const errs = e.errors.length ? ` ⚠ ${e.errors.at(-1)}` : '';
    q('.cam').textContent = !e.enabled ? '⛔ 已停用：請點擴充圖示，勾選最上面的「啟用」' : (p.length ? `已接管 ${p.length} 路 · ${p[0].w}×${p[0].h} · ${p[0].mode}` : e.pipelines.length ? '已接管，等待畫面…' : '還沒開攝影機') + errs;
    const st0 = e.states.find((x) => x.info?.calibrating !== undefined) || e.states[0];
    q('.face').textContent = !e.lastFrame ? '—' : e.lastFrame.face ? (st0?.info?.calibrating ? '有，校準中（保持自然表情）' : '有') : '沒看到臉';
    q('.hands').textContent = !e.needsHands() ? '沒用到'
      : d.handModel && d.handModel !== 'ok' ? (d.handModel === 'loading' ? '模型載入中' : d.handModel)
      : e.lastFrame ? `${(e.lastFrame.hands || []).length} 隻` : '—';
    if (e.needsPose()) q('.hands').textContent += d.poseModel === 'ok' ? ` · 身體：${e.lastFrame?.pose ? '有' : '沒看到'}` : d.poseModel ? ` · 身體：${d.poseModel === 'loading' ? '模型載入中' : d.poseModel}` : '';
    q('.aud').textContent = !e.settings?.mixAudio ? '關閉（只有你聽得到）' : AUDIO[app.mixer.state] + (app.mixer.wrapped ? '' : ' · 麥克風未接管');
    // 響指消失的狀態（沒啟用就整段藏起來）
    const vz = q('.vz');
    const seg = e.needsSeg();
    vz.style.display = seg ? '' : 'none';
    if (seg) {
      const ph = e.vanishPhase();
      const sc = e.scene, mx = app.mixer;
      const segModel = d.segModel && d.segModel !== 'ok' ? (d.segModel === 'loading' ? '人像模型載入中' : '人像模型：' + d.segModel) : null;
      q('.vst').textContent = (ph === 'gone' ? '👻 隱形中（再做一次同樣動作回來）' : ph === 'out' ? '消失中…' : ph === 'in' ? '回來中…' : '待命')
        + (sc.locked ? ' · 背景：手動拍的（已鎖定，移動電腦後要重拍）' : ` · 背景已記住 ${Math.round(sc.known * 100)}%`)
        + (segModel ? ` · ${segModel}` : '')
        + (mx.listenClicks ? ` · 聽到「啪」${mx.clicks.count} 次（${mx.rawState === 'raw' ? '獨立收音' : mx.rawState === 'opening' ? '收音開啟中' : '共用會議麥克風'}）` : '');
      const vm = q('.vmsg');
      if (!vm.dataset.busy && !sc.captured) vm.textContent = sc.known < 0.97 ? '你身後的背景鏡頭還沒看過：先按「拍背景」再離開畫面 3 秒，消失時會乾淨很多' : '';
    }
    for (const b of boxes) if (!b.row || b.row.classList.contains('open')) b.update();
    for (const st of e.states) {
      const el = root.querySelector(`.r[data-id="${st.r.id}"]`);
      if (!el) continue; // 0.12.0：自訂動作是後來加的，面板沒有那一列
      const thr = e.cfg(st.r.id).threshold ?? 0.5;
      const max = 1.5;
      el.querySelector('.fill').style.width = `${Math.min(100, (st.score / max) * 100)}%`;
      el.querySelector('.fill').style.background = st.score >= thr ? '#3ecf6e' : '#4c8dff';
      el.querySelector('.thr').style.left = `${(thr / max) * 100}%`;
      const i = st.info || {};
      el.querySelector('.sc').textContent = `${st.score.toFixed(2)} / ${thr.toFixed(2)}`;
      el.classList.toggle('fired', e.active.some((a) => a.st === st));
      el.querySelector('.nums').textContent = `分數 ${st.score.toFixed(2)}` + (i.text ? ` · ${i.text}` : '') + ` · 已觸發 ${st.fired}`;
      const sl = el.querySelector('input[type=range]');
      if (root.activeElement !== sl) sl.value = thr;
      const enabled = e.cfg(st.r.id).enabled !== false;
      const cb = el.querySelector('input.on');
      if (root.activeElement !== cb) cb.checked = enabled;
      el.classList.toggle('off', !enabled);
      el.querySelector('.tv').textContent = thr.toFixed(2);
    }
  }

  function setVisible(v, save) {
    visible = v;
    if (v && !host) {
      try { build(); } catch (e) { console.warn('[reaction-cam] 面板建立失敗', e); host = null; return; }
    }
    if (host) host.style.display = v ? '' : 'none';
    clearInterval(timer);
    if (v) timer = setInterval(() => { try { update(); } catch (e) { console.warn('[reaction-cam] 面板更新失敗', e); clearInterval(timer); } }, 100);
    if (save) window.postMessage({ type: msg('rc-save-settings'), patch: { showDebug: v } }, location.origin);
  }

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && (e.code === 'KeyR')) { e.preventDefault(); setVisible(!visible, true); }
  }, true);

  return {
    toggle() { setVisible(!visible, false); },
    sync(settings) {
      // 試鏡頁（data-rc-no-debug）預設不顯示，要用狀態膠囊裡的「進階面板」打開
      const want = (!!settings.showDebug && document.body?.dataset.rcNoDebug === undefined) || document.body?.dataset.rcForceDebug !== undefined;
      if (want === visible) return;
      const go = () => setVisible(want, false);
      if (document.documentElement) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
    },
  };
}
