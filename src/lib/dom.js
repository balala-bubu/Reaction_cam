// 不用 innerHTML 的小工具：Google Meet 有 Trusted Types 規則，用字串塞 HTML 會被擋（0.4.4 以前面板因此不會出現）。
// h('div', { class: 'x', onclick: fn }, '文字', h('b', {}, '粗體'))
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e[k] = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
// <style> 用 textContent 設定（不是 Trusted Types 管的地方）
export const css = (text) => { const s = document.createElement('style'); s.textContent = text; return s; };
