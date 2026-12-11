// 網站版專用：假的 chrome.* API，讓試鏡頁、設定頁、偵測器不用改就能在一般網頁跑。
// 只有 `node scripts/build.mjs --web` 會打包這個檔案，擴充版完全不受影響。
// storage 存在瀏覽器的 IndexedDB（圖片 dataURL 太大，localStorage 放不下）；
// 同一個瀏覽器的其他分頁用 BroadcastChannel 收到 onChanged。
(() => {
  if (globalThis.chrome?.runtime?.id) return; // 真的擴充環境就不要蓋掉

  const DB = 'reaction-cam-web', STORE = 'kv';
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  };

  const listeners = new Set();
  const bc = 'BroadcastChannel' in globalThis ? new BroadcastChannel('reaction-cam-web') : null;
  const emit = (changes) => { for (const fn of listeners) { try { fn(changes, 'local'); } catch (e) { console.error(e); } } };
  if (bc) bc.onmessage = (ev) => emit(ev.data);

  const keysOf = (k) => (k == null ? null : typeof k === 'string' ? [k] : Array.isArray(k) ? k : Object.keys(k));
  const withCb = (p, cb) => { if (typeof cb === 'function') p.then(cb, (e) => console.error(e)); return p; };

  const local = {
    get(keys, cb) {
      const p = tx('readonly', (s) => {
        const out = {};
        const ks = keysOf(keys);
        if (ks) for (const k of ks) { const r = s.get(k); r.onsuccess = () => { if (r.result !== undefined) out[k] = r.result; else if (keys && typeof keys === 'object' && !Array.isArray(keys)) out[k] = keys[k]; }; }
        else { const r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (c) { out[c.key] = c.value; c.continue(); } }; }
        return out;
      });
      return withCb(p, cb);
    },
    async set(items, cb) {
      const old = await local.get(Object.keys(items));
      const p = tx('readwrite', (s) => { for (const [k, v] of Object.entries(items)) s.put(v, k); }).then(() => {
        const changes = {};
        for (const [k, v] of Object.entries(items)) changes[k] = { oldValue: old[k], newValue: v };
        emit(changes);
        bc?.postMessage(changes);
      });
      return withCb(p, cb);
    },
    remove(keys, cb) { return withCb(tx('readwrite', (s) => { for (const k of keysOf(keys)) s.delete(k); }), cb); },
  };

  const noopEvent = { addListener() {}, removeListener() {} };
  const open = (url) => window.open(url, '_blank');

  globalThis.chrome = {
    storage: { local, onChanged: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) } },
    runtime: {
      id: 'web',
      getURL: (p) => new URL(p, document.baseURI).href,
      openOptionsPage: () => open('options.html'),
      sendMessage: () => Promise.reject(new Error('網站版沒有擴充背景程式')),
      onMessage: noopEvent,
      onInstalled: noopEvent,
    },
    tabs: {
      create: ({ url }) => open(url),
      query: async () => [],
      sendMessage: () => Promise.reject(new Error('網站版沒有分頁')),
      reload: () => location.reload(),
    },
  };
})();
