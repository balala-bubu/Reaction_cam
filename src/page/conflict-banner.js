// 偵測到同時裝了兩份 Reaction Cam（通常是舊版沒移除）時，在畫面上方顯示提醒（只有你看得到）。
import { h, css } from '../lib/dom.js';

export function showConflictBanner() {
  const go = () => {
    if (document.getElementById('reaction-cam-conflict')) return;
    const host = document.createElement('div');
    host.id = 'reaction-cam-conflict';
    host.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    const close = h('button', {}, '知道了');
    root.append(css(`
      .b{font:14px/1.5 system-ui,-apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;background:#b3261e;color:#fff;
         padding:10px 14px;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.35);max-width:560px;display:flex;gap:12px;align-items:flex-start}
      button{font:inherit;background:rgba(255,255,255,.2);color:#fff;border:0;border-radius:6px;padding:2px 8px;cursor:pointer}`),
      h('div', { class: 'b' },
        h('div', {}, h('b', {}, 'Reaction Cam 裝了兩份'), '：舊版還在，會搶走攝影機，讓新的反應無法觸發。', h('br'),
          '請到 chrome://extensions 把', h('b', {}, '舊版'), '的 Reaction Cam 按「移除」（版本號比較舊的那個），再重新整理這一頁。'),
        close));
    close.onclick = () => host.remove();
    document.documentElement.appendChild(host);
  };
  if (document.documentElement) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
}
